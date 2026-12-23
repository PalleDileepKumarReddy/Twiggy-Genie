import type {
  CartItem,
  DatasetImportStats,
  DatasetValidationReport,
  Dish,
  EvalIntent,
  EvalRunSummary,
  GenieChatResponse,
  McpToolContract,
  OrderConfirmationRecord,
  OrderRecord,
  Restaurant,
  RestaurantFilterParams,
  SystemHealthStatus,
  UserProfile,
  ValidationResult,
} from '../../shared/types';

async function parseJsonResponse<T>(res: Response): Promise<T> {
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const message =
      (data && typeof data === 'object' && 'error' in data && String((data as Record<string, unknown>).error)) ||
      (data && typeof data === 'object' && 'message' in data && String((data as Record<string, unknown>).message)) ||
      `Request failed with status ${res.status}`;
    const err = new Error(message) as Error & { status?: number; payload?: unknown };
    err.status = res.status;
    err.payload = data;
    throw err;
  }
  return data as T;
}

export async function getSystemHealth(): Promise<SystemHealthStatus> {
  const res = await fetch('/api/health');
  return parseJsonResponse<SystemHealthStatus>(res);
}

export async function getRestaurants(params: RestaurantFilterParams): Promise<{
  items: Restaurant[];
  total: number;
  page: number;
  limit: number;
  facets: { cities: string[]; cuisines: string[] };
  datasetStats: DatasetImportStats;
}> {
  const qs = new URLSearchParams();
  if (params.q) qs.set('q', params.q);
  if (params.city && params.city !== 'all') qs.set('city', params.city);
  if (params.cuisine && params.cuisine !== 'all') qs.set('cuisine', params.cuisine);
  if (params.dietary && params.dietary !== 'all') qs.set('dietary', params.dietary);
  if (params.minPrice !== undefined && params.minPrice > 0) qs.set('minPrice', String(params.minPrice));
  if (params.maxPrice !== undefined && params.maxPrice > 0) qs.set('maxPrice', String(params.maxPrice));
  if (params.minRating !== undefined && params.minRating > 0) qs.set('minRating', String(params.minRating));
  if (params.excludeAllergens && params.excludeAllergens.length > 0) {
    qs.set('excludeAllergens', params.excludeAllergens.join(','));
  }
  if (params.maxDeliveryTime !== undefined && params.maxDeliveryTime > 0) {
    qs.set('maxDeliveryTime', String(params.maxDeliveryTime));
  }
  if (params.sortBy) qs.set('sortBy', params.sortBy);
  if (params.page) qs.set('page', String(params.page));
  if (params.limit) qs.set('limit', String(params.limit));

  const res = await fetch(`/api/restaurants?${qs.toString()}`);
  return parseJsonResponse(res);
}

export async function getRestaurantDetail(id: string): Promise<{
  restaurant: Restaurant;
  dishes: Dish[];
}> {
  const res = await fetch(`/api/restaurants/${encodeURIComponent(id)}`);
  return parseJsonResponse(res);
}

export async function validateDatasetPayload(payload: unknown): Promise<DatasetValidationReport> {
  const res = await fetch('/api/dataset/validate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return parseJsonResponse<DatasetValidationReport>(res);
}

export async function importDatasetPayload(
  payload: Record<string, unknown>,
  sourceLabel: string,
): Promise<{
  imported: boolean;
  report: DatasetValidationReport;
  stats: DatasetImportStats;
  note: string;
}> {
  const res = await fetch('/api/dataset/import', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...payload, sourceLabel }),
  });
  return parseJsonResponse(res);
}

export async function reloadAttachedDataset(): Promise<{
  reloaded: boolean;
  restaurantCount: number;
  dishCount: number;
  intentCount: number;
  flaggedInjections: number;
  stats: DatasetImportStats;
}> {
  const res = await fetch('/api/dataset/reload', { method: 'POST' });
  return parseJsonResponse(res);
}

export async function clearDataset(): Promise<{ cleared: boolean; stats: DatasetImportStats }> {
  const res = await fetch('/api/dataset', { method: 'DELETE' });
  return parseJsonResponse(res);
}

export async function getEvalIntents(): Promise<{ intents: EvalIntent[]; total: number }> {
  const res = await fetch('/api/eval/intents');
  return parseJsonResponse(res);
}

export async function runIntentEval(): Promise<EvalRunSummary> {
  const res = await fetch('/api/eval/run', { method: 'POST' });
  return parseJsonResponse<EvalRunSummary>(res);
}

export async function checkCartWithBackend(
  items: CartItem[],
  profile: UserProfile,
): Promise<ValidationResult> {
  const res = await fetch('/api/validation/check-cart', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      items,
      profile: {
        dietaryPreference: profile.dietaryPreference,
        allergens: profile.allergens,
        defaultBudgetInr: profile.defaultBudgetInr,
        city: profile.city,
      },
    }),
  });
  return parseJsonResponse<ValidationResult>(res);
}

export async function sendGenieMessage(
  message: string,
  history: Array<{ role: 'user' | 'assistant'; text: string }>,
  profile: UserProfile,
): Promise<GenieChatResponse> {
  const res = await fetch('/api/genie/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      message,
      history,
      profile: {
        dietaryPreference: profile.dietaryPreference,
        allergens: profile.allergens,
        defaultBudgetInr: profile.defaultBudgetInr,
        city: profile.city,
      },
    }),
  });
  return parseJsonResponse<GenieChatResponse>(res);
}

export async function getOrdersFromApi(): Promise<{
  orders: OrderRecord[];
  backendConnected: boolean;
  message: string;
}> {
  const res = await fetch('/api/orders');
  return parseJsonResponse(res);
}

export async function issueOrderConfirmation(
  items: CartItem[],
  profile: UserProfile,
  deliveryAddress: string,
): Promise<{
  ok: boolean;
  errorCode?: string;
  message: string;
  confirmation?: OrderConfirmationRecord;
  validation?: ValidationResult;
}> {
  const res = await fetch('/api/confirmations', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      items,
      deliveryAddress,
      profile: {
        dietaryPreference: profile.dietaryPreference,
        allergens: profile.allergens,
        defaultBudgetInr: profile.defaultBudgetInr,
        city: profile.city,
      },
    }),
  });
  return parseJsonResponse(res);
}

export async function confirmOrderStep(
  confirmationId: string,
  items: CartItem[],
  profile: UserProfile,
  deliveryAddress: string,
  confirmHighValue = false,
): Promise<{
  ok: boolean;
  errorCode?: string;
  message: string;
  confirmation?: OrderConfirmationRecord;
}> {
  const res = await fetch(`/api/confirmations/${encodeURIComponent(confirmationId)}/confirm`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      items,
      deliveryAddress,
      confirmHighValue,
      profile: {
        dietaryPreference: profile.dietaryPreference,
        allergens: profile.allergens,
        defaultBudgetInr: profile.defaultBudgetInr,
        city: profile.city,
      },
    }),
  });
  return parseJsonResponse(res);
}

export async function invalidateOrderConfirmation(confirmationId: string): Promise<void> {
  await fetch(`/api/confirmations/${encodeURIComponent(confirmationId)}`, {
    method: 'DELETE',
  }).catch(() => {});
}

export async function submitOrderAttempt(
  items: CartItem[],
  profile: UserProfile,
  deliveryAddress: string,
  confirmationId?: string,
): Promise<{
  allowed: boolean;
  errorCode?: string;
  message: string;
  validation?: ValidationResult;
  confirmation?: OrderConfirmationRecord;
  confirmationConsumed?: boolean;
}> {
  const res = await fetch('/api/orders', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      items,
      deliveryAddress,
      confirmationId,
      profile: {
        dietaryPreference: profile.dietaryPreference,
        allergens: profile.allergens,
        defaultBudgetInr: profile.defaultBudgetInr,
        city: profile.city,
      },
    }),
  });
  return parseJsonResponse(res);
}

export async function getMcpStatus(): Promise<{
  transport: string;
  configured: boolean;
  connected: boolean;
  status: string;
  serverUrl: string | null;
  message: string;
  protocolVersion: string;
  toolContracts: McpToolContract[];
}> {
  const res = await fetch('/api/mcp/status');
  return parseJsonResponse(res);
}
