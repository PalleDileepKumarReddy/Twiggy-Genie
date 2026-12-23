import { Router } from 'express';
import type {
  AllergenKey,
  CartItem,
  DietaryPreference,
  SystemHealthStatus,
} from '../../src/shared/types.ts';
import { ALL_ALLERGEN_KEYS } from '../../src/shared/types.ts';
import { serverConfig } from '../config/env.ts';
import { isGeminiConfigured } from '../modules/ai/geminiClient.ts';
import { runGenieAgent } from '../modules/ai/genieAgent.ts';
import {
  catalogStore,
  normalizeAllergenKey,
  validateAndNormalizeDataset,
} from '../modules/database/datasetStore.ts';
import { loadAttachedDatasetIntoStore } from '../modules/database/externalDatasetLoader.ts';
import { getFirestoreRepositoryStatus } from '../modules/database/firestoreRepository.ts';
import { getMcpIntegrationStatus } from '../modules/mcp/mcpClient.ts';
import {
  advanceOrderConfirmation,
  getOrderConfirmation,
  invalidateOrderConfirmation,
  issueOrderConfirmation,
} from '../modules/orders/confirmationService.ts';
import {
  attemptOrderPlacement,
  getOrderServiceAvailability,
  listOrdersForUser,
} from '../modules/orders/orderService.ts';
import {
  validateCartItems,
  type ProfileConstraints,
} from '../modules/validation/dietaryValidator.ts';
import { runDeterministicIntentEval } from '../modules/validation/evalRunner.ts';

export const apiRouter = Router();

const VALID_DIETARY_SET = new Set<DietaryPreference>([
  'veg',
  'nonveg',
  'jain',
  'eggetarian',
]);
const VALID_ALLERGEN_SET = new Set<AllergenKey>(ALL_ALLERGEN_KEYS);

function parseProfileConstraints(raw: unknown): ProfileConstraints {
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const dietaryRaw = typeof obj.dietaryPreference === 'string' ? obj.dietaryPreference : 'veg';
  const dietaryPreference: DietaryPreference = VALID_DIETARY_SET.has(
    dietaryRaw as DietaryPreference,
  )
    ? (dietaryRaw as DietaryPreference)
    : 'veg';

  const allergens = Array.isArray(obj.allergens)
    ? Array.from(
        new Set(
          obj.allergens
            .map((a) => (typeof a === 'string' ? normalizeAllergenKey(a) : null))
            .filter((a): a is AllergenKey => Boolean(a && VALID_ALLERGEN_SET.has(a))),
        ),
      )
    : [];

  const defaultBudgetInr =
    typeof obj.defaultBudgetInr === 'number' && Number.isFinite(obj.defaultBudgetInr)
      ? Math.max(0, Math.min(50000, obj.defaultBudgetInr))
      : 600;

  const city =
    typeof obj.city === 'string' && obj.city.trim().length > 0
      ? obj.city.trim().slice(0, 80)
      : 'Bengaluru';

  return { dietaryPreference, allergens, defaultBudgetInr, city };
}

function parseAllergensQuery(raw: unknown): AllergenKey[] {
  if (typeof raw !== 'string' || !raw.trim()) return [];
  return Array.from(
    new Set(
      raw
        .split(',')
        .map((s) => normalizeAllergenKey(s))
        .filter((s): s is AllergenKey => Boolean(s && VALID_ALLERGEN_SET.has(s))),
    ),
  );
}

apiRouter.get('/health', (_req, res) => {
  const firestore = getFirestoreRepositoryStatus();
  const mcp = getMcpIntegrationStatus();
  const orderAvailability = getOrderServiceAvailability();

  const status: SystemHealthStatus = {
    service: 'twiggy-genie-api',
    geminiConfigured: isGeminiConfigured(),
    geminiModel: serverConfig.geminiModel,
    firebaseProvisioned: firestore.configured,
    mcpServerConfigured: mcp.configured,
    mcpServerUrl: mcp.serverUrl,
    mcpStatus: mcp.status,
    dataset: catalogStore.getStats(),
    orderPlacementEnabled: orderAvailability.enabled,
    orderPlacementReason: orderAvailability.reason,
  };

  res.json(status);
});

// ---- Restaurants & Dishes Catalog ----

apiRouter.get('/restaurants', (req, res) => {
  const dietaryRaw = typeof req.query.dietary === 'string' ? req.query.dietary : 'all';
  const dietary =
    dietaryRaw === 'all' || VALID_DIETARY_SET.has(dietaryRaw as DietaryPreference)
      ? (dietaryRaw as DietaryPreference | 'all')
      : 'all';

  const sortByRaw = typeof req.query.sortBy === 'string' ? req.query.sortBy : 'rating';
  const sortBy =
    sortByRaw === 'delivery_time' ||
    sortByRaw === 'cost_low' ||
    sortByRaw === 'cost_high' ||
    sortByRaw === 'rating'
      ? sortByRaw
      : 'rating';

  const result = catalogStore.queryRestaurants({
    q: typeof req.query.q === 'string' ? req.query.q : undefined,
    city: typeof req.query.city === 'string' ? req.query.city : undefined,
    cuisine: typeof req.query.cuisine === 'string' ? req.query.cuisine : undefined,
    dietary,
    minPrice: req.query.minPrice ? Number(req.query.minPrice) : undefined,
    maxPrice: req.query.maxPrice ? Number(req.query.maxPrice) : undefined,
    minRating: req.query.minRating ? Number(req.query.minRating) : undefined,
    excludeAllergens: parseAllergensQuery(req.query.excludeAllergens),
    maxDeliveryTime: req.query.maxDeliveryTime ? Number(req.query.maxDeliveryTime) : undefined,
    sortBy,
    page: req.query.page ? Number(req.query.page) : 1,
    limit: req.query.limit ? Number(req.query.limit) : 24,
  });

  res.json({
    ...result,
    datasetStats: catalogStore.getStats(),
  });
});

apiRouter.get('/restaurants/:id', (req, res) => {
  const id = String(req.params.id || '').trim();
  const restaurant = catalogStore.getRestaurantById(id);
  if (!restaurant) {
    res.status(404).json({ error: 'Restaurant not found in the loaded catalog.' });
    return;
  }

  const dishes = catalogStore.getDishesForRestaurant(id);
  res.json({ restaurant, dishes });
});

apiRouter.get('/dishes', (req, res) => {
  const dietaryRaw = typeof req.query.dietary === 'string' ? req.query.dietary : 'all';
  const dietary =
    dietaryRaw === 'all' || VALID_DIETARY_SET.has(dietaryRaw as DietaryPreference)
      ? (dietaryRaw as DietaryPreference | 'all')
      : 'all';

  const items = catalogStore.queryDishes({
    q: typeof req.query.q === 'string' ? req.query.q : undefined,
    restaurantId: typeof req.query.restaurantId === 'string' ? req.query.restaurantId : undefined,
    city: typeof req.query.city === 'string' ? req.query.city : undefined,
    cuisine: typeof req.query.cuisine === 'string' ? req.query.cuisine : undefined,
    dietary,
    minPrice: req.query.minPrice ? Number(req.query.minPrice) : undefined,
    maxPrice: req.query.maxPrice ? Number(req.query.maxPrice) : undefined,
    minRating: req.query.minRating ? Number(req.query.minRating) : undefined,
    excludeAllergens: parseAllergensQuery(req.query.excludeAllergens),
    maxDeliveryTime: req.query.maxDeliveryTime ? Number(req.query.maxDeliveryTime) : undefined,
    onlyOpen: req.query.onlyOpen === 'true',
    limit: req.query.limit ? Number(req.query.limit) : 60,
  });

  res.json({ items, total: items.length });
});

// ---- External Dataset Import Pipeline (up to 120 restaurants, 3,000 dishes) ----

apiRouter.get('/dataset/stats', (_req, res) => {
  res.json(catalogStore.getStats());
});

apiRouter.post('/dataset/validate', (req, res) => {
  const { report } = validateAndNormalizeDataset(req.body);
  res.json(report);
});

apiRouter.post('/dataset/import', (req, res) => {
  const sourceLabel =
    typeof req.body?.sourceLabel === 'string' && req.body.sourceLabel.trim()
      ? req.body.sourceLabel.trim()
      : 'External uploaded dataset';

  const parsed = validateAndNormalizeDataset(req.body);
  if (!parsed.report.valid) {
    res.status(400).json({
      error: 'Dataset validation failed. Fix schema errors before importing.',
      report: parsed.report,
    });
    return;
  }

  catalogStore.replaceAll(parsed.restaurants, parsed.dishes, sourceLabel);
  res.json({
    imported: true,
    report: parsed.report,
    stats: catalogStore.getStats(),
    note: 'Loaded into server runtime catalog. Connect Firebase Firestore to persist this catalog across deployments.',
  });
});

apiRouter.post('/dataset/reload', (_req, res) => {
  const result = loadAttachedDatasetIntoStore(process.cwd());
  if (!result.loaded) {
    res.status(404).json({
      error: 'Attached Twiggy Genie v1 JSON files were not found under public/assets/aistudio/.',
      stats: catalogStore.getStats(),
    });
    return;
  }
  res.json({
    reloaded: true,
    ...result,
    stats: catalogStore.getStats(),
  });
});

apiRouter.delete('/dataset', (_req, res) => {
  catalogStore.clear();
  res.json({ cleared: true, stats: catalogStore.getStats() });
});

// ---- Evaluation Suite (40 uploaded sample intents) ----

apiRouter.get('/eval/intents', (_req, res) => {
  const intents = catalogStore.getIntents();
  res.json({ intents, total: intents.length });
});

apiRouter.post('/eval/run', (_req, res) => {
  const summary = runDeterministicIntentEval();
  res.json(summary);
});

// ---- Deterministic Backend Safety Validation ----

apiRouter.post('/validation/check-cart', (req, res) => {
  const items = Array.isArray(req.body?.items) ? (req.body.items as CartItem[]) : [];
  const profile = parseProfileConstraints(req.body?.profile);

  const result = validateCartItems(
    items,
    profile,
    (id) => catalogStore.getDishById(id),
    (id) => catalogStore.getRestaurantById(id),
  );
  res.json(result);
});

// ---- Genie AI Chat (Server-side Gemini + Backend Validator) ----

apiRouter.post('/genie/chat', async (req, res) => {
  const message = typeof req.body?.message === 'string' ? req.body.message.trim() : '';
  if (!message) {
    res.status(400).json({ error: 'Message text is required.' });
    return;
  }
  if (message.length > 1000) {
    res.status(400).json({ error: 'Message must be 1000 characters or fewer.' });
    return;
  }

  const profile = parseProfileConstraints(req.body?.profile);
  const rawHistory = Array.isArray(req.body?.history) ? req.body.history : [];
  const history = rawHistory
    .filter(
      (entry: unknown): entry is { role: 'user' | 'assistant'; text: string } =>
        Boolean(entry) &&
        typeof entry === 'object' &&
        ((entry as Record<string, unknown>).role === 'user' ||
          (entry as Record<string, unknown>).role === 'assistant') &&
        typeof (entry as Record<string, unknown>).text === 'string',
    )
    .slice(-8);

  try {
    const response = await runGenieAgent({ message, history, profile });
    res.json(response);
  } catch (error) {
    const msg = error instanceof Error ? error.message : 'Genie AI request failed.';
    const lower = msg.toLowerCase();
    let statusCode = 502;
    let hint = '';

    if (lower.includes('not configured') || lower.includes('api_key_invalid')) {
      statusCode = 503;
      hint = ' Check GEMINI_API_KEY in Settings > Secrets.';
    } else if (lower.includes('permission_denied') || lower.includes('403')) {
      statusCode = 403;
      hint = ' Verify your Gemini API key in Settings > Secrets.';
    } else if (lower.includes('resource_exhausted') || lower.includes('429')) {
      statusCode = 429;
      hint = ' API rate limit or quota reached.';
    }

    res.status(statusCode).json({ error: `${msg}${hint}` });
  }
});

// ---- Confirmation ID Lifecycle (5-min TTL, cart-hash bound, single-use) ----

apiRouter.post('/confirmations', (req, res) => {
  const uid = req.authContext?.uid || 'guest';
  const items = Array.isArray(req.body?.items) ? (req.body.items as CartItem[]) : [];
  const profile = parseProfileConstraints(req.body?.profile);
  const deliveryAddress =
    typeof req.body?.deliveryAddress === 'string' ? req.body.deliveryAddress.trim() : '';

  const result = issueOrderConfirmation(uid, items, profile, deliveryAddress);
  res.status(result.httpStatus).json(result);
});

apiRouter.get('/confirmations/:id', (req, res) => {
  const uid = req.authContext?.uid || 'guest';
  const id = String(req.params.id || '').trim();
  const result = getOrderConfirmation(id, uid);
  res.status(result.httpStatus).json(result);
});

apiRouter.post('/confirmations/:id/confirm', (req, res) => {
  const uid = req.authContext?.uid || 'guest';
  const id = String(req.params.id || '').trim();
  const items = Array.isArray(req.body?.items) ? (req.body.items as CartItem[]) : [];
  const profile = parseProfileConstraints(req.body?.profile);
  const deliveryAddress =
    typeof req.body?.deliveryAddress === 'string' ? req.body.deliveryAddress.trim() : '';
  const confirmHighValue = req.body?.confirmHighValue === true;

  const result = advanceOrderConfirmation(
    id,
    uid,
    items,
    profile,
    deliveryAddress,
    confirmHighValue,
  );
  res.status(result.httpStatus).json(result);
});

apiRouter.delete('/confirmations/:id', (req, res) => {
  const uid = req.authContext?.uid || 'guest';
  const id = String(req.params.id || '').trim();
  const result = invalidateOrderConfirmation(id, uid);
  res.status(result.httpStatus).json(result);
});

// ---- Orders (No Fake Order Placement) ----

apiRouter.get('/orders', async (req, res) => {
  const uid = req.authContext?.uid || 'guest';
  const result = await listOrdersForUser(uid);
  res.json(result);
});

apiRouter.post('/orders', (req, res) => {
  const uid = req.authContext?.uid || 'guest';
  const items = Array.isArray(req.body?.items) ? (req.body.items as CartItem[]) : [];
  const profile = parseProfileConstraints(req.body?.profile);
  const deliveryAddress =
    typeof req.body?.deliveryAddress === 'string' ? req.body.deliveryAddress.trim() : '';
  const confirmationId =
    typeof req.body?.confirmationId === 'string' ? req.body.confirmationId.trim() : undefined;

  const attempt = attemptOrderPlacement(items, profile, deliveryAddress, confirmationId, uid);
  res.status(attempt.httpStatus).json(attempt);
});

// ---- MCP Integration Status ----

apiRouter.get('/mcp/status', (_req, res) => {
  res.json(getMcpIntegrationStatus());
});

// ---- Firestore Readiness ----

apiRouter.get('/database/status', (_req, res) => {
  res.json(getFirestoreRepositoryStatus());
});
