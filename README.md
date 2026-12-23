# Twiggy Genie

An AI-powered food ordering platform for India built with React 19, Vite, Tailwind CSS v4, Express, and the Gemini Interactions API (`@google/genai`).

Twiggy Genie enforces strict **separation of concerns** between the frontend, backend API, AI orchestration agent, deterministic dietary/allergen safety validator, dataset storage layer, and remote MCP boundary.

---

## Current Status

| Component | Status | Notes |
| --- | --- | --- |
| React Frontend & Responsive UI | Working | Discover, Restaurants & Menus, Genie AI Chat, Cart Drawer, Orders, Account & Setup |
| External Catalog Dataset (`v1`) | Loaded | **120 restaurants** (`R001`–`R120`: 111 open, 9 closed), **3,000 dishes** (`D0001`–`D3000`), **40 eval intents** across 6 Indian cities |
| Backend Dietary & Allergen Validator | Working | Enforces `veg`, `nonveg`, `jain`, `eggetarian`, allergen blocking, closed-restaurant blocking, and `> ₹2,000` secondary confirmation flag |
| Prompt-Injection Isolation | Working | Flags and isolates 8 directive-like restaurant descriptions strictly as inert data |
| Deterministic 40-Intent Eval Suite | Working | `40 / 40` passing via `POST /api/eval/run` |
| Genie AI (Gemini Server-Side) | Configured (via secret) | Uses `@google/genai` `ai.interactions.create` with `gemini-helium` strictly on the server |
| Firebase Auth & Firestore | Provisioning pending | Client SDK modules, `firebase-blueprint.json`, and `firestore.rules` exist; live project provisioning has not yet completed |
| Live Order Placement & Payments | Intentionally disabled | Returns HTTP `503` (`ORDER_BACKEND_NOT_CONNECTED`) instead of fabricating orders |
| Standalone Remote MCP Server | Scaffold only | Contracts defined in `server/modules/mcp/mcpClient.ts` (`status: "not_configured"`) |

---

## Tech Stack

- **Frontend:** React 19, TypeScript, Vite 8, Tailwind CSS v4, `lucide-react`
- **Backend:** Node.js, Express 4, `tsx` (dev runner), `dotenv`
- **AI:** `@google/genai` Interactions API (server-side only, never exposed to frontend)
- **Database / Auth (scaffolded & ready):** Firebase Web SDK (`firebase` v13), Firestore rules (`firestore.rules`), schema blueprint (`firebase-blueprint.json`)
- **MCP Integration Boundary:** Prepared for a separate Streamable HTTP MCP server (`mcp-server/`)

---

## Local Setup

### Prerequisites
- Node.js 20+ and `npm`
- A Gemini API key from [Google AI Studio](https://aistudio.google.com/apikey)

### Steps

1. **Install dependencies**
   ```bash
   npm install
   ```

2. **Configure environment variables**
   Copy `.env.example` to `.env`:
   ```bash
   cp .env.example .env
   ```
   Fill in your Gemini API key:
   ```env
   GEMINI_API_KEY="your_api_key_here"
   ```
   *(In AI Studio Secrets, where `GEMINI_API_KEY` is reserved, the server also resolves `Twiggygenie` case-insensitively as a fallback.)*

   Optional variables (when ready to wire Firebase or MCP):
   ```env
   VITE_FIREBASE_API_KEY=""
   VITE_FIREBASE_AUTH_DOMAIN=""
   VITE_FIREBASE_PROJECT_ID=""
   VITE_FIREBASE_STORAGE_BUCKET=""
   VITE_FIREBASE_MESSAGING_SENDER_ID=""
   VITE_FIREBASE_APP_ID=""
   VITE_FIREBASE_FIRESTORE_DATABASE_ID=""

   MCP_SERVER_URL=""
   MCP_SERVER_AUTH_TOKEN=""
   ```

3. **Run the full-stack dev server**
   ```bash
   npm run dev
   ```
   Express mounts Vite middleware and serves both frontend and `/api/*` routes at `http://localhost:3000`.

4. **Type-check & build**
   ```bash
   npm run lint
   npm run build
   ```

> **Note:** Do not open `index.html` directly in a browser — run `npm run dev` so the Express server handles dataset loading, safety validation, and server-side Gemini API calls.

---

## Available Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Starts Express + Vite dev middleware on port `3000` (`tsx server.ts`) |
| `npm run start` | Runs the server entry point (`node server.ts`) |
| `npm run build` | Builds the React frontend into `dist/` |
| `npm run preview` | Previews the built frontend via Vite |
| `npm run lint` | Runs TypeScript check (`tsc --noEmit`) |
| `npm run clean` | Removes `dist/` and `server.js` |

---

## Uploaded Dataset (`public/assets/aistudio/`)

At server boot, `server/modules/database/externalDatasetLoader.ts` automatically loads and normalizes the external dataset from `public/assets/aistudio/`:

- `restaurants_4b5456c2.json` / `restaurants_49dd90a1.csv` — **120 restaurants** (`R001`–`R120`) across Bengaluru, Mumbai, Delhi, Hyderabad, Chennai, and Pune
- `dishes_c83e1dea.json` / `dishes_ed8fe10b.csv` — **3,000 dishes** (`D0001`–`D3000`, 25 per restaurant)
- `intents_9135aee9.json` — **40 sample intents** used by the deterministic evaluation runner
- `README_15ee2593.md` — dataset specification

No final restaurant or dish arrays are hardcoded in source code.

---

## Key API Endpoints

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/api/health` | Runtime health, Gemini/Firebase/MCP status, and loaded dataset counts |
| `GET` | `/api/restaurants` | Filterable, sortable restaurant search (`q`, `city`, `cuisine`, `dietary`, `minPrice`, `maxPrice`, `minRating`, `excludeAllergens`, `maxDeliveryTime`, `sortBy`, `page`, `limit`) |
| `GET` | `/api/restaurants/:id` | Restaurant detail + full menu (e.g., `/api/restaurants/R001`) |
| `GET` | `/api/dishes` | Dish-level search and filtering (supports `onlyOpen=true`) |
| `GET` | `/api/dataset/stats` | Current catalog stats (open/closed, injection flags, intent count) |
| `POST` | `/api/dataset/validate` | Schema & metadata dry-run validator for external JSON/CSV imports |
| `POST` | `/api/dataset/import` | Imports validated external dataset into runtime catalog store |
| `POST` | `/api/dataset/reload` | Reloads the attached `v1` JSON dataset files from `public/assets/aistudio/` |
| `DELETE` | `/api/dataset` | Clears the staged runtime catalog |
| `GET` | `/api/eval/intents` | Lists the 40 loaded evaluation intents |
| `POST` | `/api/eval/run` | Runs the deterministic safety/validation eval suite |
| `POST` | `/api/validation/check-cart` | Authoritative backend dietary, allergen, closed-restaurant, and `> ₹2,000` check |
| `POST` | `/api/genie/chat` | Gemini intent parsing + authoritative catalog lookup + backend safety validation |
| `GET` | `/api/orders` | Returns order history boundary (no fabricated orders) |
| `POST` | `/api/orders` | Validates cart safety, then returns HTTP `503` until fulfillment backend is connected |
| `GET` | `/api/mcp/status` | Honest MCP connection state and read-only tool contract manifest |
| `GET` | `/api/database/status` | Firestore readiness check |

---

## What Remains Before Production

1. Provision a live **Firebase project** (Auth + Firestore) and populate `VITE_FIREBASE_*`, then wire server-side Firebase Admin token verification in `server/modules/auth/authMiddleware.ts`.
2. Connect a real **payment & fulfillment provider** (e.g., Razorpay/Stripe + restaurant dispatch webhooks) before enabling `POST /api/orders`.
3. Build and deploy the standalone **Streamable HTTP MCP server** inside `mcp-server/` and set `MCP_SERVER_URL`.
4. Add **live LLM-in-the-loop evaluations** alongside the deterministic 40-intent runner, multi-turn in-chat cart mutations, and restaurant imagery.

See [`ARCHITECTURE.md`](./ARCHITECTURE.md) for module boundaries, data flow, and security invariants.
