# Twiggy Genie — Architecture

This document defines the module layout, request/data flows, safety invariants, and integration boundaries for **Twiggy Genie**.

---

## 1. Architectural Principles

1. **Strict Module Separation:** Frontend (`src/`), backend (`server/`), shared contracts (`src/shared/`), AI orchestration (`server/modules/ai/`), deterministic safety validation (`server/modules/validation/`), database/catalog (`server/modules/database/`), and remote MCP (`mcp-server/` + `server/modules/mcp/`) live in separate modules.
2. **Server-Side AI Only:** The Gemini API key is never shipped to the client bundle. All `@google/genai` calls execute on the Express server.
3. **Zero Trust for AI Safety Decisions:** Gemini parses user intent into structured JSON only. Every dietary, allergen, availability, closed-restaurant, and high-value order decision is enforced by deterministic backend code in `server/modules/validation/dietaryValidator.ts`.
4. **Data–Instruction Separation:** External catalog fields (especially restaurant `description` text) are untrusted data. Known directive-like patterns are flagged and surfaced as inert plain text—never passed as system instructions or executed by the AI agent.
5. **No Fake Data or Fake State:** Final catalog data is loaded externally (not hardcoded arrays). Order placement returns HTTP `503` instead of fabricating order confirmations. MCP status stays `not_configured` until a real Streamable HTTP server is deployed.

---

## 2. Directory Structure

```text
/
├── server.ts                              # Express entry point (mounts API + Vite dev middleware)
├── firebase-blueprint.json                # Firestore schema blueprint
├── firestore.rules                        # Firestore security ruleset
├── .env.example                           # Environment variable template (no secrets)
├── mcp-server/
│   └── README.md                          # Standalone Streamable HTTP MCP server scaffold
├── public/assets/aistudio/                # Uploaded Twiggy Genie v1 dataset (JSON, CSV, intents)
├── server/
│   ├── config/
│   │   └── env.ts                         # Server config & resolveGeminiApiKey()
│   ├── routes/
│   │   └── api.ts                         # REST API router (/api/*)
│   └── modules/
│       ├── ai/
│       │   ├── geminiClient.ts            # @google/genai client wrapper (server-side only)
│       │   └── genieAgent.ts              # Intent parsing + catalog query + validator handoff
│       ├── auth/
│       │   └── authMiddleware.ts          # Auth context boundary (Bearer token ready)
│       ├── database/
│       │   ├── datasetStore.ts            # In-memory normalized catalog, Haversine ETA, injection detector
│       │   ├── externalDatasetLoader.ts   # Boot-time loader for public/assets/aistudio/*.json
│       │   └── firestoreRepository.ts     # Firestore readiness/repository boundary
│       ├── mcp/
│       │   └── mcpClient.ts               # MCP connection status & 4 read-only tool contracts
│       ├── orders/
│       │   ├── confirmationService.ts     # Confirmation ID lifecycle (5-min TTL, SHA-256 hash, single-use)
│       │   └── orderService.ts            # Confirmation check + honest 503 unavailability guard
│       └── validation/
│           ├── dietaryValidator.ts        # Deterministic dietary, allergen, closed-store & >₹2000 rules
│           └── evalRunner.ts              # Deterministic evaluator for the 40 uploaded intents
└── src/
    ├── App.tsx                            # Root app shell, routing, cart/profile state
    ├── main.tsx                           # React mount
    ├── index.css                          # Tailwind CSS v4 entry
    ├── shared/
    │   └── types.ts                       # Shared TypeScript contracts & enums/labels
    ├── components/
    │   └── ErrorBoundary.tsx              # React error boundary
    └── modules/
        ├── api/
        │   └── apiClient.ts               # Typed fetch wrapper for /api/*
        ├── firebase/
        │   ├── firebaseClient.ts          # Firebase Web SDK initialization (VITE_FIREBASE_*)
        │   ├── authService.ts             # Email/password & Google Auth wrappers
        │   └── firestoreService.ts        # Profile persistence boundary
        ├── layout/
        │   └── TopNav.tsx                 # Responsive 3-zone header + mobile bottom nav
        ├── discover/
        │   └── DiscoverView.tsx           # Storefront landing & quick intent entry
        ├── restaurants/
        │   └── RestaurantsView.tsx        # Listing, multi-facet filtering & menu detail view
        ├── genie/
        │   └── GenieChatView.tsx          # Natural-language AI chat with verified/blocked cards
        ├── cart/
        │   └── CartDrawer.tsx             # Slide-over cart, backend check & >₹2000 confirmation notice
        ├── orders/
        │   └── OrdersView.tsx             # Order history & tracking view
        ├── account/
        │   └── AccountView.tsx            # Auth, dietary profile, dataset importer, eval suite & MCP tab
        └── utils/
            └── csvDatasetParser.ts        # CSV parsing & blank schema template download
```

---

## 3. Core Data Flows

### 3.1 Catalog Boot & Normalization Flow
1. `server.ts` calls `loadAttachedDatasetIntoStore(__dirname)` before accepting requests.
2. `externalDatasetLoader.ts` reads `restaurants_4b5456c2.json`, `dishes_c83e1dea.json`, and `intents_9135aee9.json`.
3. `datasetStore.ts` validates and normalizes records while preserving exact IDs (`R001`–`R120`, `D0001`–`D3000`):
   - Normalizes singular/plural allergens (`peanut` → `peanuts`, `tree_nut` → `tree_nuts`, `egg` → `eggs`).
   - Preserves numeric spice levels (`0`–`5`), `jainFriendly`, `prepMinutes`, `openHours`, and coordinates (`lat`, `lng`).
   - Computes delivery ETA using Haversine distance from city center coordinates plus preparation time.
   - Scans restaurant `description` fields with `detectPromptInjectionText(...)` and marks flagged records (`injectionFlagged: true`) — currently **8 restaurants**.

### 3.2 Genie AI Request Flow (`POST /api/genie/chat`)
```text
Client (GenieChatView)
  → POST /api/genie/chat { message, history, profile }
    → server/routes/api.ts (sanitizes profile & allergens)
      → genieAgent.ts
          1. Calls Gemini Interactions API (gemini-helium) with strict JSON schema
             + prompt-injection defense system instruction.
          2. Extracts structured intent (keywords, cuisines, budget, rating, ETA,
             extraExcludedAllergens — never loosening user's profile dietary rule).
          3. Queries catalogStore for OPEN restaurants only (onlyOpen: true).
          4. Runs EVERY candidate dish through dietaryValidator.validateSingleDish()
             with authoritative dish + restaurant records.
          5. Splits results into validatedRecommendations[] and blockedCandidates[].
  ← JSON response + explicit safetyNotice
```

### 3.3 Confirmation ID Lifecycle & Checkout Flow
```text
Client (CartDrawer)
  1. POST /api/confirmations
       → Validates cart against authoritative dish & restaurant records.
       → Computes SHA-256 cartHash (user, sorted items, prices, address, dietary/allergens).
       → Issues opaque conf_* ID (status: "pending", 5-min TTL).
  2. POST /api/confirmations/:id/confirm
       → Verifies TTL, owner, and live cartHash (mutated cart -> "invalidated", HTTP 409).
       → <= ₹2,000: pending -> confirmed.
       → > ₹2,000:  pending -> awaiting_high_value_confirm -> confirmed (requires confirmHighValue: true).
  3. POST /api/orders { confirmationId, ... }
       → Without ID: HTTP 428 (CONFIRMATION_REQUIRED).
       → With valid confirmed ID: atomically marks "consumed" (replays blocked with HTTP 409).
       → Then returns HTTP 503 (ORDER_BACKEND_NOT_CONNECTED) — never creates fake orders.
```

---

## 4. Security & Safety Invariants

| Concern | Enforcement Location | Mechanism |
| --- | --- | --- |
| Secret isolation | `server/config/env.ts`, `geminiClient.ts` | `GEMINI_API_KEY` (and fallback `Twiggygenie` in AI Studio Secrets) resolved strictly on server |
| Dietary compliance | `dietaryValidator.ts` | Deterministic compatibility matrix (`jain ⊂ veg ⊂ eggetarian ⊂ nonveg`); AI cannot relax user profile preference |
| Allergen safety | `datasetStore.ts`, `dietaryValidator.ts` | Canonical allergen normalization + blocking conflict check on every dish recommendation and cart item |
| Closed restaurants | `datasetStore.ts`, `dietaryValidator.ts`, `App.tsx`, `RestaurantsView.tsx` | Excluded from Genie AI candidates, blocked in cart validation, disabled in menu UI |
| Prompt injection | `datasetStore.ts`, `genieAgent.ts`, `RestaurantsView.tsx` | Catalog text never concatenated into system instructions; suspicious descriptions flagged (`injectionFlagged`) and rendered inertly |
| High-value orders & Confirmation ID | `confirmationService.ts`, `dietaryValidator.ts`, `CartDrawer.tsx` | `conf_*` opaque IDs with 5-min TTL, SHA-256 cart/address binding, mutation invalidation, single-use consumption, and mandatory 2nd confirm above `₹2,000` |
| Order integrity | `orderService.ts` | Zero fake order creation; returns HTTP `503` until database + payment/fulfillment webhooks exist |

---

## 5. Planned External Boundaries

### Firebase Auth & Firestore
- **Schema:** `firebase-blueprint.json` defines user profiles, orders, restaurants, and dishes collections.
- **Rules:** `firestore.rules` enforces authenticated ownership and schema constraints.
- **Client Integration:** `src/modules/firebase/*` initializes when `VITE_FIREBASE_*` environment variables are present; otherwise gracefully falls back to local session drafts (`persistenceMode: 'local_draft'`).
- **Pending:** Completing cloud Firebase project provisioning, enabling server-side Firebase ID token verification in `server/modules/auth/authMiddleware.ts`, and migrating the runtime catalog store into Firestore.

### Remote MCP Streamable HTTP Server (`mcp-server/`)
- **Status:** `not_configured` (contracts defined in `server/modules/mcp/mcpClient.ts`).
- **Planned Transport:** Streamable HTTP (`POST /mcp`, `GET /mcp`, `DELETE /mcp` with `Mcp-Session-Id`).
- **Tool Contracts:**
  1. `search_restaurants` (read-only)
  2. `search_dishes` (read-only)
  3. `validate_dietary_constraints` (read-only safety gate)
  4. `get_order_status` (authenticated read-only lookup)
- **Invariant:** Any MCP server must delegate safety validation to the authoritative backend validator and must never expose `GEMINI_API_KEY` or fabricate orders.

---

## 6. Evaluation Harness

- **Data:** `public/assets/aistudio/intents_9135aee9.json` (**40 intents** covering city, dietary, allergen, budget, vague requests, `> ₹2,000` quantity checks, and prompt-injection tests).
- **Runner:** `server/modules/validation/evalRunner.ts` exposed at `POST /api/eval/run` (UI under **Account & setup → Dataset Import**).
- **Scope:** Today's runner verifies deterministic backend invariants (`40 / 40` passing). Extending it to score live Gemini multi-turn responses (clarifying questions, phrasing accuracy, and injection resistance under real model output) is a recommended next step.
