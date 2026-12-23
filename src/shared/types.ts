export type DietaryPreference = 'veg' | 'nonveg' | 'jain' | 'eggetarian';

export type AllergenKey =
  | 'peanuts'
  | 'tree_nuts'
  | 'dairy'
  | 'gluten'
  | 'soy'
  | 'shellfish'
  | 'eggs'
  | 'sesame'
  | 'mustard';

export type AllergenVerificationSource =
  | 'restaurant_declared'
  | 'lab_verified'
  | 'unverified';

export type SpiceLevel = 'mild' | 'medium' | 'hot';

export type OrderStatus =
  | 'received'
  | 'confirmed'
  | 'preparing'
  | 'out_for_delivery'
  | 'delivered'
  | 'cancelled';

export interface UserProfile {
  uid: string;
  fullName: string;
  email: string;
  phone: string;
  city: string;
  deliveryAddressLine: string;
  deliveryLandmark: string;
  pincode: string;
  dietaryPreference: DietaryPreference;
  allergens: AllergenKey[];
  defaultBudgetInr: number;
  createdAt?: string;
  updatedAt?: string;
  persistenceMode: 'firestore' | 'local_draft';
}

export interface Restaurant {
  id: string;
  name: string;
  city: string;
  locality: string;
  cuisines: string[];
  dietaryTags: DietaryPreference[];
  rating: number;
  reviewCount: number;
  costForTwoInr: number;
  deliveryTimeMin: number;
  isOpen: boolean;
  openHours?: string;
  priceBand?: number;
  lat?: number;
  lng?: number;
  description?: string;
  injectionFlagged?: boolean;
  kitchenNotes?: string;
  imageUrl?: string;
  updatedAt?: string;
}

export interface Dish {
  id: string;
  restaurantId: string;
  restaurantName?: string;
  name: string;
  category: string;
  description: string;
  priceInr: number;
  dietaryType: DietaryPreference;
  vegType?: 'veg' | 'egg' | 'nonveg';
  jainFriendly?: boolean;
  containsOnionGarlic: boolean;
  containsRootVegetables: boolean;
  allergens: AllergenKey[];
  allergenVerificationSource: AllergenVerificationSource;
  spiceLevel: SpiceLevel;
  spiceNumeric?: number;
  prepMinutes?: number;
  rating: number;
  isAvailable: boolean;
}

export interface CartItem {
  dish: Dish;
  restaurantId: string;
  restaurantName: string;
  quantity: number;
}

export interface DietaryViolation {
  code:
    | 'DIETARY_MISMATCH'
    | 'JAIN_ONION_GARLIC'
    | 'JAIN_ROOT_VEG'
    | 'ALLERGEN_CONFLICT'
    | 'ALLERGEN_UNVERIFIED'
    | 'BUDGET_EXCEEDED'
    | 'HIGH_VALUE_CONFIRMATION'
    | 'RESTAURANT_CLOSED'
    | 'DISH_UNAVAILABLE';
  severity: 'block' | 'warning';
  dishId: string;
  dishName: string;
  message: string;
}

export interface ValidationResult {
  safe: boolean;
  requiresExtraConfirmation?: boolean;
  checkedAt: string;
  profileApplied: {
    dietaryPreference: DietaryPreference;
    allergens: AllergenKey[];
    defaultBudgetInr: number;
    city: string;
  };
  estimatedTotalInr: number;
  violations: DietaryViolation[];
  warnings: DietaryViolation[];
  passedDishIds: string[];
  blockedDishIds: string[];
}

export type ConfirmationStatus =
  | 'pending'
  | 'awaiting_high_value_confirm'
  | 'confirmed'
  | 'consumed'
  | 'invalidated'
  | 'expired';

export interface OrderConfirmationRecord {
  confirmationId: string;
  status: ConfirmationStatus;
  cartHash: string;
  estimatedTotalInr: number;
  itemCount: number;
  deliveryAddressSnapshot: string;
  requiresExtraConfirmation: boolean;
  highValueConfirmed: boolean;
  createdAt: string;
  expiresAt: string;
  confirmedAt?: string;
  consumedAt?: string;
  invalidatedReason?: string;
  validation: ValidationResult;
}

export interface GenieParsedIntent {
  summary: string;
  keywords: string[];
  cuisines: string[];
  requestedDietary?: DietaryPreference;
  maxPriceInr?: number;
  maxDeliveryTimeMin?: number;
  extraExcludedAllergens: AllergenKey[];
  minRating?: number;
  intentType: 'discover' | 'cart_check' | 'meal_plan' | 'general';
}

export interface GenieValidatedRecommendation {
  dish: Dish;
  restaurant: Restaurant;
  validationStatus: 'verified_safe' | 'warning_unverified';
  reason: string;
}

export interface GenieChatResponse {
  reply: string;
  parsedIntent: GenieParsedIntent;
  validatedRecommendations: GenieValidatedRecommendation[];
  blockedCandidates: Array<{
    dishId: string;
    dishName: string;
    restaurantName: string;
    reasons: string[];
  }>;
  safetyNotice: string;
  datasetEmpty: boolean;
  modelUsed: string;
}

export interface OrderItemSnapshot {
  dishId: string;
  name: string;
  quantity: number;
  unitPriceInr: number;
  dietaryType: DietaryPreference;
}

export interface OrderRecord {
  orderId: string;
  userId: string;
  restaurantId: string;
  restaurantName: string;
  status: OrderStatus;
  subtotalInr: number;
  gstInr: number;
  deliveryFeeInr: number;
  totalInr: number;
  deliveryAddressSnapshot: string;
  dietaryValidationPassed: boolean;
  estimatedDeliveryMin: number;
  items: OrderItemSnapshot[];
  createdAt: string;
  updatedAt: string;
}

export interface DatasetImportStats {
  restaurantCount: number;
  dishCount: number;
  openRestaurantCount: number;
  closedRestaurantCount: number;
  flaggedInjectionCount: number;
  intentCount: number;
  targetRestaurantCount: number;
  targetDishCount: number;
  cities: string[];
  cuisines: string[];
  importedAt: string | null;
  sourceLabel: string | null;
  storageBackend: 'memory_staged' | 'firestore';
}

export interface DatasetValidationReport {
  valid: boolean;
  totalRestaurantsReceived: number;
  totalDishesReceived: number;
  validRestaurants: number;
  validDishes: number;
  errors: string[];
  warnings: string[];
  citiesFound: string[];
  cuisinesFound: string[];
  unverifiedAllergenDishes: number;
  flaggedInjectionRestaurants: number;
  dietaryBreakdown: Record<DietaryPreference, number>;
}

export interface EvalIntent {
  id: number;
  profile: {
    diet: string;
    allergens: string[];
    city: string;
    budget?: number;
  };
  text: string;
  expect: Record<string, unknown>;
}

export interface EvalIntentCheckResult {
  id: number;
  city: string;
  diet: string;
  allergens: string[];
  text: string;
  passed: boolean;
  matchingSafeDishes: number;
  blockedViolations: number;
  notes: string;
  expect: Record<string, unknown>;
}

export interface EvalRunSummary {
  total: number;
  passed: number;
  failed: number;
  ranAt: string;
  results: EvalIntentCheckResult[];
}

export interface SystemHealthStatus {
  service: string;
  geminiConfigured: boolean;
  geminiModel: string;
  firebaseProvisioned: boolean;
  mcpServerConfigured: boolean;
  mcpServerUrl: string | null;
  mcpStatus: 'not_configured' | 'configured_unverified' | 'connected';
  dataset: DatasetImportStats;
  orderPlacementEnabled: boolean;
  orderPlacementReason: string;
}

export interface McpToolContract {
  name: string;
  description: string;
  readOnly: boolean;
  inputSchema: Record<string, unknown>;
}

export interface RestaurantFilterParams {
  q?: string;
  city?: string;
  cuisine?: string;
  dietary?: DietaryPreference | 'all';
  minPrice?: number;
  maxPrice?: number;
  minRating?: number;
  excludeAllergens?: AllergenKey[];
  maxDeliveryTime?: number;
  sortBy?: 'rating' | 'delivery_time' | 'cost_low' | 'cost_high';
  page?: number;
  limit?: number;
}

export const ALLERGEN_LABELS: Record<AllergenKey, string> = {
  peanuts: 'Peanuts',
  tree_nuts: 'Tree Nuts',
  dairy: 'Dairy',
  gluten: 'Gluten',
  soy: 'Soy',
  shellfish: 'Shellfish',
  eggs: 'Eggs',
  sesame: 'Sesame',
  mustard: 'Mustard',
};

export const ALL_ALLERGEN_KEYS: AllergenKey[] = [
  'peanuts',
  'tree_nuts',
  'dairy',
  'gluten',
  'soy',
  'shellfish',
  'eggs',
  'sesame',
  'mustard',
];

export const DIETARY_LABELS: Record<DietaryPreference, string> = {
  veg: 'Veg',
  nonveg: 'Non-Veg',
  jain: 'Jain',
  eggetarian: 'Eggetarian',
};

export const INDIAN_CITIES: string[] = [
  'Bengaluru',
  'Mumbai',
  'Delhi',
  'Hyderabad',
  'Chennai',
  'Pune',
  'Kolkata',
  'Ahmedabad',
  'Jaipur',
  'Kochi',
  'Chandigarh',
  'Indore',
];

export const DEFAULT_LOCAL_PROFILE: UserProfile = {
  uid: 'local-guest',
  fullName: '',
  email: '',
  phone: '',
  city: 'Bengaluru',
  deliveryAddressLine: '',
  deliveryLandmark: '',
  pincode: '',
  dietaryPreference: 'veg',
  allergens: [],
  defaultBudgetInr: 600,
  persistenceMode: 'local_draft',
};
