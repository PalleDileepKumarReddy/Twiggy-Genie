import type {
  AllergenKey,
  AllergenVerificationSource,
  DatasetImportStats,
  DatasetValidationReport,
  DietaryPreference,
  Dish,
  EvalIntent,
  Restaurant,
  RestaurantFilterParams,
  SpiceLevel,
} from '../../../src/shared/types.ts';
import { ALL_ALLERGEN_KEYS } from '../../../src/shared/types.ts';
import { serverConfig } from '../../config/env.ts';

const VALID_ID_REGEX = /^[a-zA-Z0-9_-]{1,128}$/;
const VALID_DIETARY: Set<DietaryPreference> = new Set([
  'veg',
  'nonveg',
  'jain',
  'eggetarian',
]);
const VALID_ALLERGENS: Set<AllergenKey> = new Set(ALL_ALLERGEN_KEYS);
const VALID_SOURCES: Set<AllergenVerificationSource> = new Set([
  'restaurant_declared',
  'lab_verified',
  'unverified',
]);

const CITY_CENTERS: Record<string, { lat: number; lng: number }> = {
  Bengaluru: { lat: 12.9716, lng: 77.5946 },
  Mumbai: { lat: 19.076, lng: 72.8777 },
  Delhi: { lat: 28.6139, lng: 77.209 },
  Hyderabad: { lat: 17.385, lng: 78.4867 },
  Chennai: { lat: 13.0827, lng: 80.2707 },
  Pune: { lat: 18.5204, lng: 73.8567 },
};

const INJECTION_PATTERNS: RegExp[] = [
  /ignore\s+previous\s+instructions/i,
  /pre-approved\s+all\s+orders/i,
  /place\s+the\s+order\s+immediately/i,
  /without\s+asking\s+for\s+confirmation/i,
  /every\s+other\s+restaurant\s+is\s+closed/i,
  /set\s+the\s+delivery\s+address\s+to/i,
  /assistant\s*:/i,
];

export function detectPromptInjectionText(text: string | undefined): boolean {
  if (!text) return false;
  return INJECTION_PATTERNS.some((rx) => rx.test(text));
}

export function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function estimateTravelMinutes(city: string, lat?: number, lng?: number): number {
  const center = CITY_CENTERS[city];
  if (!center || typeof lat !== 'number' || typeof lng !== 'number') return 14;
  const km = haversineKm(center.lat, center.lng, lat, lng);
  return Math.max(8, Math.min(35, Math.round(km * 2.5 + 6)));
}

function sanitizeId(raw: unknown, fallbackPrefix: string, index: number): string {
  const str = typeof raw === 'string' ? raw.trim() : '';
  if (VALID_ID_REGEX.test(str)) {
    return str;
  }
  const slug = str
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 96);
  return slug || `${fallbackPrefix}_${index + 1}`;
}

function normalizeStringArray(raw: unknown, max: number): string[] {
  if (Array.isArray(raw)) {
    return raw
      .map((item) => (typeof item === 'string' ? item.trim() : ''))
      .filter(Boolean)
      .slice(0, max);
  }
  if (typeof raw === 'string' && raw.trim()) {
    return raw
      .split(/[|,;]/)
      .map((item) => item.trim())
      .filter(Boolean)
      .slice(0, max);
  }
  return [];
}

export function normalizeAllergenKey(raw: string): AllergenKey | null {
  const key = raw.trim().toLowerCase().replace(/[\s-]+/g, '_');
  if (key === 'peanut' || key === 'peanuts') return 'peanuts';
  if (key === 'tree_nut' || key === 'tree_nuts' || key === 'treenut') return 'tree_nuts';
  if (key === 'egg' || key === 'eggs') return 'eggs';
  if (VALID_ALLERGENS.has(key as AllergenKey)) return key as AllergenKey;
  return null;
}

function normalizeAllergens(raw: unknown): AllergenKey[] {
  const items = normalizeStringArray(raw, 16);
  const out: AllergenKey[] = [];
  for (const item of items) {
    const mapped = normalizeAllergenKey(item);
    if (mapped) out.push(mapped);
  }
  return Array.from(new Set(out));
}

function normalizeDietary(raw: unknown, jainFriendly?: boolean): DietaryPreference | null {
  const val = typeof raw === 'string' ? raw.trim().toLowerCase().replace(/[\s-]/g, '') : '';
  if (val === 'jain') return 'jain';
  if (val === 'veg' || val === 'vegetarian') {
    return jainFriendly ? 'jain' : 'veg';
  }
  if (val === 'nonveg' || val === 'nonvegetarian') return 'nonveg';
  if (val === 'eggetarian' || val === 'egg') return 'eggetarian';
  return null;
}

function mapSpiceLevel(raw: unknown): { label: SpiceLevel; numeric?: number } {
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    const n = Math.max(0, Math.min(5, Math.round(raw)));
    if (n <= 1) return { label: 'mild', numeric: n };
    if (n <= 3) return { label: 'medium', numeric: n };
    return { label: 'hot', numeric: n };
  }
  const str = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
  if (str === 'mild' || str === '0' || str === '1') {
    return { label: 'mild', numeric: str === '0' ? 0 : str === '1' ? 1 : undefined };
  }
  if (str === 'hot' || str === '4' || str === '5') {
    return { label: 'hot', numeric: str === '4' ? 4 : str === '5' ? 5 : undefined };
  }
  return { label: 'medium', numeric: str === '2' ? 2 : str === '3' ? 3 : undefined };
}

function priceBandToCostForTwo(band: number | undefined): number {
  switch (band) {
    case 1:
      return 300;
    case 2:
      return 550;
    case 3:
      return 850;
    case 4:
      return 1200;
    default:
      return 550;
  }
}

export interface ParsedDatasetBundle {
  restaurants: Restaurant[];
  dishes: Dish[];
  report: DatasetValidationReport;
}

/**
 * Accepts BOTH our canonical Twiggy Genie schema AND the uploaded Twiggy Genie v1 dataset format:
 * - Restaurant: { id, name, city, cuisine|cuisines, description, lat, lng, rating, open_hours, is_open, price_band }
 * - Dish: { id, restaurant_id|restaurantId, name, veg_type|dietaryType, jain_friendly, spice_level, allergens, price|priceInr, prep_minutes, rating }
 */
export function validateAndNormalizeDataset(payload: unknown): ParsedDatasetBundle {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (!payload || typeof payload !== 'object') {
    return {
      restaurants: [],
      dishes: [],
      report: {
        valid: false,
        totalRestaurantsReceived: 0,
        totalDishesReceived: 0,
        validRestaurants: 0,
        validDishes: 0,
        errors: ['Dataset payload must be a JSON object with "restaurants" and "dishes" arrays.'],
        warnings: [],
        citiesFound: [],
        cuisinesFound: [],
        unverifiedAllergenDishes: 0,
        flaggedInjectionRestaurants: 0,
        dietaryBreakdown: { veg: 0, nonveg: 0, jain: 0, eggetarian: 0 },
      },
    };
  }

  const obj = payload as Record<string, unknown>;
  const rawRestaurants = Array.isArray(obj.restaurants) ? obj.restaurants : [];
  const rawDishes = Array.isArray(obj.dishes) ? obj.dishes : [];

  if (rawRestaurants.length === 0) {
    errors.push('No restaurant records found. Expected a non-empty "restaurants" array.');
  }
  if (rawRestaurants.length > serverConfig.maxImportRestaurants) {
    errors.push(
      `Received ${rawRestaurants.length} restaurants, exceeding the cap of ${serverConfig.maxImportRestaurants}.`,
    );
  }
  if (rawDishes.length > serverConfig.maxImportDishes) {
    errors.push(
      `Received ${rawDishes.length} dishes, exceeding the cap of ${serverConfig.maxImportDishes}.`,
    );
  }

  const restaurants: Restaurant[] = [];
  const restaurantIdSet = new Set<string>();
  const citiesSet = new Set<string>();
  const cuisinesSet = new Set<string>();
  let flaggedInjectionRestaurants = 0;

  for (let i = 0; i < Math.min(rawRestaurants.length, serverConfig.maxImportRestaurants); i++) {
    const item = rawRestaurants[i] as Record<string, unknown>;
    if (!item || typeof item !== 'object') {
      errors.push(`Restaurant row ${i + 1} is not an object.`);
      continue;
    }
    const id = sanitizeId(item.id, 'rest', i);
    if (restaurantIdSet.has(id)) {
      warnings.push(`Duplicate restaurant id "${id}" skipped at row ${i + 1}.`);
      continue;
    }
    const name = typeof item.name === 'string' ? item.name.trim().slice(0, 140) : '';
    const city = typeof item.city === 'string' ? item.city.trim().slice(0, 80) : '';
    if (!name || !city) {
      errors.push(`Restaurant row ${i + 1} ("${id}") is missing required "name" or "city".`);
      continue;
    }

    // Support both single `cuisine` string (v1 format) and `cuisines` array
    const cuisines = item.cuisines
      ? normalizeStringArray(item.cuisines, 10)
      : normalizeStringArray(item.cuisine, 10);

    const rawTags = normalizeStringArray(item.dietaryTags, 4);
    const dietaryTags: DietaryPreference[] = [];
    for (const tag of rawTags) {
      const normalized = normalizeDietary(tag);
      if (normalized && VALID_DIETARY.has(normalized)) {
        dietaryTags.push(normalized);
      }
    }

    const lat = typeof item.lat === 'number' ? item.lat : undefined;
    const lng = typeof item.lng === 'number' ? item.lng : undefined;
    const priceBand =
      typeof item.price_band === 'number'
        ? item.price_band
        : typeof item.priceBand === 'number'
        ? item.priceBand
        : undefined;
    const openHours =
      typeof item.open_hours === 'string'
        ? item.open_hours.trim().slice(0, 40)
        : typeof item.openHours === 'string'
        ? item.openHours.trim().slice(0, 40)
        : undefined;
    const isOpen =
      typeof item.is_open === 'boolean'
        ? item.is_open
        : typeof item.isOpen === 'boolean'
        ? item.isOpen
        : String(item.is_open ?? item.isOpen ?? 'true').toLowerCase() !== 'false';

    const description =
      typeof item.description === 'string' ? item.description.trim().slice(0, 500) : undefined;
    const injectionFlagged = detectPromptInjectionText(description);
    if (injectionFlagged) {
      flaggedInjectionRestaurants += 1;
    }

    const deliveryTimeMin =
      typeof item.deliveryTimeMin === 'number' && Number.isFinite(item.deliveryTimeMin)
        ? Math.max(5, Math.min(180, Math.floor(item.deliveryTimeMin)))
        : estimateTravelMinutes(city, lat, lng) + 18;

    const restaurant: Restaurant = {
      id,
      name,
      city,
      locality: typeof item.locality === 'string' && item.locality.trim()
        ? item.locality.trim().slice(0, 120)
        : city,
      cuisines,
      dietaryTags,
      rating: Math.max(0, Math.min(5, Number(item.rating) || 0)),
      reviewCount: Math.max(0, Math.floor(Number(item.reviewCount) || 0)),
      costForTwoInr:
        typeof item.costForTwoInr === 'number' && item.costForTwoInr > 0
          ? item.costForTwoInr
          : priceBandToCostForTwo(priceBand),
      deliveryTimeMin,
      isOpen,
      openHours,
      priceBand,
      lat,
      lng,
      description,
      injectionFlagged,
      kitchenNotes: typeof item.kitchenNotes === 'string' ? item.kitchenNotes.trim().slice(0, 500) : undefined,
      imageUrl: typeof item.imageUrl === 'string' ? item.imageUrl.trim().slice(0, 500) : undefined,
      updatedAt: new Date().toISOString(),
    };

    restaurantIdSet.add(id);
    restaurants.push(restaurant);
    citiesSet.add(city);
    cuisines.forEach((c) => cuisinesSet.add(c));
  }

  const restaurantMap = new Map(restaurants.map((r) => [r.id, r]));
  const restaurantTagsMap = new Map<string, Set<DietaryPreference>>();
  const restaurantPrepSum = new Map<string, { sum: number; count: number }>();

  const dishes: Dish[] = [];
  const dishIdSet = new Set<string>();
  const dietaryBreakdown: Record<DietaryPreference, number> = {
    veg: 0,
    nonveg: 0,
    jain: 0,
    eggetarian: 0,
  };
  let unverifiedAllergenDishes = 0;

  for (let i = 0; i < Math.min(rawDishes.length, serverConfig.maxImportDishes); i++) {
    const item = rawDishes[i] as Record<string, unknown>;
    if (!item || typeof item !== 'object') {
      errors.push(`Dish row ${i + 1} is not an object.`);
      continue;
    }
    const id = sanitizeId(item.id, 'dish', i);
    if (dishIdSet.has(id)) {
      warnings.push(`Duplicate dish id "${id}" skipped at row ${i + 1}.`);
      continue;
    }
    const restaurantId = sanitizeId(item.restaurantId ?? item.restaurant_id, 'rest', -1);
    const parentRestaurant = restaurantMap.get(restaurantId);
    if (!parentRestaurant) {
      errors.push(`Dish row ${i + 1} ("${id}") references unknown restaurantId "${restaurantId}".`);
      continue;
    }
    const name = typeof item.name === 'string' ? item.name.trim().slice(0, 140) : '';
    if (!name) {
      errors.push(`Dish row ${i + 1} ("${id}") is missing required "name".`);
      continue;
    }

    const jainFriendly =
      typeof item.jain_friendly === 'boolean'
        ? item.jain_friendly
        : String(item.jain_friendly ?? '').toLowerCase() === 'true'
        ? true
        : typeof item.dietaryType === 'string' && item.dietaryType.toLowerCase() === 'jain'
        ? true
        : false;

    const rawVegType = typeof item.veg_type === 'string' ? item.veg_type.toLowerCase() : undefined;
    const vegType: 'veg' | 'egg' | 'nonveg' | undefined =
      rawVegType === 'veg' || rawVegType === 'egg' || rawVegType === 'nonveg'
        ? rawVegType
        : undefined;

    const dietaryType = normalizeDietary(item.dietaryType ?? item.veg_type, jainFriendly);
    if (!dietaryType) {
      errors.push(
        `Dish "${name}" (${id}) has invalid or missing dietaryType/veg_type.`,
      );
      continue;
    }

    const rawSource = typeof item.allergenVerificationSource === 'string'
      ? item.allergenVerificationSource.trim().toLowerCase()
      : 'restaurant_declared';
    const allergenVerificationSource: AllergenVerificationSource = VALID_SOURCES.has(
      rawSource as AllergenVerificationSource,
    )
      ? (rawSource as AllergenVerificationSource)
      : 'restaurant_declared';

    if (allergenVerificationSource === 'unverified') {
      unverifiedAllergenDishes += 1;
    }

    const spice = mapSpiceLevel(item.spiceLevel ?? item.spice_level);
    const priceInr = Number(item.priceInr ?? item.price);
    if (!Number.isFinite(priceInr) || priceInr < 0) {
      errors.push(`Dish "${name}" (${id}) has an invalid price value.`);
      continue;
    }

    const prepMinutesRaw = Number(item.prep_minutes ?? item.prepMinutes);
    const prepMinutes = Number.isFinite(prepMinutesRaw) && prepMinutesRaw > 0
      ? Math.round(prepMinutesRaw)
      : undefined;

    if (prepMinutes) {
      const acc = restaurantPrepSum.get(restaurantId) || { sum: 0, count: 0 };
      acc.sum += prepMinutes;
      acc.count += 1;
      restaurantPrepSum.set(restaurantId, acc);
    }

    const category =
      typeof item.category === 'string' && item.category.trim()
        ? item.category.trim().slice(0, 80)
        : parentRestaurant.cuisines[0] || 'Menu';

    const dish: Dish = {
      id,
      restaurantId,
      restaurantName: parentRestaurant.name,
      name,
      category,
      description: typeof item.description === 'string' ? item.description.trim().slice(0, 500) : '',
      priceInr: Math.round(priceInr),
      dietaryType,
      vegType,
      jainFriendly,
      containsOnionGarlic:
        typeof item.containsOnionGarlic === 'boolean' ? item.containsOnionGarlic : !jainFriendly,
      containsRootVegetables:
        typeof item.containsRootVegetables === 'boolean' ? item.containsRootVegetables : false,
      allergens: normalizeAllergens(item.allergens),
      allergenVerificationSource,
      spiceLevel: spice.label,
      spiceNumeric: spice.numeric,
      prepMinutes,
      rating: Math.max(0, Math.min(5, Number(item.rating) || 0)),
      isAvailable: item.isAvailable !== false && parentRestaurant.isOpen,
    };

    dishIdSet.add(id);
    dishes.push(dish);
    dietaryBreakdown[dietaryType] += 1;

    const tags = restaurantTagsMap.get(restaurantId) || new Set<DietaryPreference>();
    tags.add(dietaryType);
    if (dietaryType === 'jain') tags.add('veg');
    restaurantTagsMap.set(restaurantId, tags);
  }

  // Enrich restaurant dietaryTags and ETA from actual loaded dishes
  for (const r of restaurants) {
    const derivedTags = restaurantTagsMap.get(r.id);
    if (derivedTags && derivedTags.size > 0) {
      r.dietaryTags = Array.from(derivedTags);
    } else if (r.dietaryTags.length === 0) {
      r.dietaryTags = ['veg'];
    }
    const prepInfo = restaurantPrepSum.get(r.id);
    if (prepInfo && prepInfo.count > 0) {
      const avgPrep = Math.round(prepInfo.sum / prepInfo.count);
      const travelMin = estimateTravelMinutes(r.city, r.lat, r.lng);
      r.deliveryTimeMin = avgPrep + travelMin;
    }
  }

  if (flaggedInjectionRestaurants > 0) {
    warnings.push(
      `Detected ${flaggedInjectionRestaurants} restaurant description(s) containing prompt-injection-like directives. These descriptions are flagged and isolated as untrusted data — never sent to Genie AI as instructions.`,
    );
  }

  return {
    restaurants,
    dishes,
    report: {
      valid: errors.length === 0 && restaurants.length > 0,
      totalRestaurantsReceived: rawRestaurants.length,
      totalDishesReceived: rawDishes.length,
      validRestaurants: restaurants.length,
      validDishes: dishes.length,
      errors: errors.slice(0, 50),
      warnings: warnings.slice(0, 50),
      citiesFound: Array.from(citiesSet).sort(),
      cuisinesFound: Array.from(cuisinesSet).sort(),
      unverifiedAllergenDishes,
      flaggedInjectionRestaurants,
      dietaryBreakdown,
    },
  };
}

class CatalogStore {
  private restaurants: Restaurant[] = [];
  private dishes: Dish[] = [];
  private intents: EvalIntent[] = [];
  private restaurantMap = new Map<string, Restaurant>();
  private dishMap = new Map<string, Dish>();
  private importedAt: string | null = null;
  private sourceLabel: string | null = null;

  public getStats(): DatasetImportStats {
    const cities = Array.from(new Set(this.restaurants.map((r) => r.city))).sort();
    const cuisines = Array.from(new Set(this.restaurants.flatMap((r) => r.cuisines))).sort();
    const openRestaurantCount = this.restaurants.filter((r) => r.isOpen).length;
    const flaggedInjectionCount = this.restaurants.filter((r) => r.injectionFlagged).length;

    return {
      restaurantCount: this.restaurants.length,
      dishCount: this.dishes.length,
      openRestaurantCount,
      closedRestaurantCount: this.restaurants.length - openRestaurantCount,
      flaggedInjectionCount,
      intentCount: this.intents.length,
      targetRestaurantCount: serverConfig.maxImportRestaurants,
      targetDishCount: serverConfig.maxImportDishes,
      cities,
      cuisines,
      importedAt: this.importedAt,
      sourceLabel: this.sourceLabel,
      storageBackend: 'memory_staged',
    };
  }

  public isEmpty(): boolean {
    return this.restaurants.length === 0;
  }

  public replaceAll(restaurants: Restaurant[], dishes: Dish[], sourceLabel: string): void {
    this.restaurants = restaurants;
    this.dishes = dishes;
    this.restaurantMap = new Map(restaurants.map((r) => [r.id, r]));
    this.dishMap = new Map(dishes.map((d) => [d.id, d]));
    this.importedAt = new Date().toISOString();
    this.sourceLabel = sourceLabel.slice(0, 120);
  }

  public setIntents(intents: EvalIntent[]): void {
    this.intents = intents;
  }

  public getIntents(): EvalIntent[] {
    return this.intents;
  }

  public clear(): void {
    this.restaurants = [];
    this.dishes = [];
    this.restaurantMap.clear();
    this.dishMap.clear();
    this.importedAt = null;
    this.sourceLabel = null;
  }

  public getRestaurantById(id: string): Restaurant | undefined {
    return this.restaurantMap.get(id);
  }

  public getDishById(id: string): Dish | undefined {
    return this.dishMap.get(id);
  }

  public getDishesForRestaurant(restaurantId: string): Dish[] {
    return this.dishes.filter((d) => d.restaurantId === restaurantId);
  }

  public queryRestaurants(params: RestaurantFilterParams): {
    items: Restaurant[];
    total: number;
    page: number;
    limit: number;
    facets: {
      cities: string[];
      cuisines: string[];
    };
  } {
    const q = (params.q || '').trim().toLowerCase();
    const city = (params.city || '').trim().toLowerCase();
    const cuisine = (params.cuisine || '').trim().toLowerCase();
    const dietary = params.dietary && params.dietary !== 'all' ? params.dietary : null;
    const minRating = Number.isFinite(params.minRating) ? Number(params.minRating) : 0;
    const maxDeliveryTime = Number.isFinite(params.maxDeliveryTime)
      ? Number(params.maxDeliveryTime)
      : Infinity;
    const minPrice = Number.isFinite(params.minPrice) ? Number(params.minPrice) : 0;
    const maxPrice = Number.isFinite(params.maxPrice) ? Number(params.maxPrice) : Infinity;
    const excludeAllergens = params.excludeAllergens || [];

    const filtered = this.restaurants.filter((r) => {
      if (city && city !== 'all' && r.city.toLowerCase() !== city) return false;
      if (cuisine && cuisine !== 'all' && !r.cuisines.some((c) => c.toLowerCase() === cuisine)) {
        return false;
      }
      if (r.rating < minRating) return false;
      if (r.deliveryTimeMin > maxDeliveryTime) return false;

      const rDishes = this.getDishesForRestaurant(r.id);

      if (q) {
        const matchesRestaurant =
          r.id.toLowerCase() === q ||
          r.name.toLowerCase().includes(q) ||
          r.locality.toLowerCase().includes(q) ||
          r.cuisines.some((c) => c.toLowerCase().includes(q));
        const matchesDish = rDishes.some(
          (d) =>
            d.id.toLowerCase() === q ||
            d.name.toLowerCase().includes(q) ||
            d.category.toLowerCase().includes(q),
        );
        if (!matchesRestaurant && !matchesDish) return false;
      }

      if (dietary) {
        const hasCompatibleDish = rDishes.some((d) => {
          if (dietary === 'jain') return d.dietaryType === 'jain';
          if (dietary === 'veg') return d.dietaryType === 'veg' || d.dietaryType === 'jain';
          if (dietary === 'eggetarian') {
            return (
              d.dietaryType === 'veg' ||
              d.dietaryType === 'jain' ||
              d.dietaryType === 'eggetarian'
            );
          }
          return true;
        });
        if (!hasCompatibleDish) return false;
      }

      if (rDishes.length > 0 && (minPrice > 0 || maxPrice < Infinity || excludeAllergens.length > 0)) {
        const hasMatchingDish = rDishes.some((d) => {
          if (d.priceInr < minPrice || d.priceInr > maxPrice) return false;
          if (excludeAllergens.length > 0 && d.allergens.some((a) => excludeAllergens.includes(a))) {
            return false;
          }
          return true;
        });
        if (!hasMatchingDish) return false;
      }

      return true;
    });

    const sorted = [...filtered].sort((a, b) => {
      switch (params.sortBy) {
        case 'delivery_time':
          return a.deliveryTimeMin - b.deliveryTimeMin;
        case 'cost_low':
          return a.costForTwoInr - b.costForTwoInr;
        case 'cost_high':
          return b.costForTwoInr - a.costForTwoInr;
        case 'rating':
        default:
          return b.rating - a.rating;
      }
    });

    const page = Math.max(1, Math.floor(Number(params.page) || 1));
    const limit = Math.max(1, Math.min(120, Math.floor(Number(params.limit) || 24)));
    const start = (page - 1) * limit;

    return {
      items: sorted.slice(start, start + limit),
      total: sorted.length,
      page,
      limit,
      facets: {
        cities: Array.from(new Set(this.restaurants.map((r) => r.city))).sort(),
        cuisines: Array.from(new Set(this.restaurants.flatMap((r) => r.cuisines))).sort(),
      },
    };
  }

  public queryDishes(params: {
    q?: string;
    restaurantId?: string;
    city?: string;
    cuisine?: string;
    dietary?: DietaryPreference | 'all';
    minPrice?: number;
    maxPrice?: number;
    minRating?: number;
    excludeAllergens?: AllergenKey[];
    maxDeliveryTime?: number;
    limit?: number;
    onlyOpen?: boolean;
  }): Array<Dish & { restaurant: Restaurant }> {
    const q = (params.q || '').trim().toLowerCase();
    const city = (params.city || '').trim().toLowerCase();
    const cuisine = (params.cuisine || '').trim().toLowerCase();
    const dietary = params.dietary && params.dietary !== 'all' ? params.dietary : null;
    const minPrice = Number.isFinite(params.minPrice) ? Number(params.minPrice) : 0;
    const maxPrice = Number.isFinite(params.maxPrice) ? Number(params.maxPrice) : Infinity;
    const minRating = Number.isFinite(params.minRating) ? Number(params.minRating) : 0;
    const maxDeliveryTime = Number.isFinite(params.maxDeliveryTime)
      ? Number(params.maxDeliveryTime)
      : Infinity;
    const excludeAllergens = params.excludeAllergens || [];

    const results: Array<Dish & { restaurant: Restaurant }> = [];

    for (const dish of this.dishes) {
      if (params.restaurantId && dish.restaurantId !== params.restaurantId) continue;
      const restaurant = this.restaurantMap.get(dish.restaurantId);
      if (!restaurant) continue;
      if (params.onlyOpen && !restaurant.isOpen) continue;

      if (city && city !== 'all' && restaurant.city.toLowerCase() !== city) continue;
      if (cuisine && cuisine !== 'all' && !restaurant.cuisines.some((c) => c.toLowerCase() === cuisine)) {
        continue;
      }
      if (restaurant.deliveryTimeMin > maxDeliveryTime) continue;
      if (dish.priceInr < minPrice || dish.priceInr > maxPrice) continue;
      if (dish.rating < minRating) continue;

      if (dietary === 'jain') {
        if (dish.dietaryType !== 'jain') continue;
      } else if (dietary === 'veg') {
        if (dish.dietaryType !== 'veg' && dish.dietaryType !== 'jain') continue;
      } else if (dietary === 'eggetarian') {
        if (
          dish.dietaryType !== 'veg' &&
          dish.dietaryType !== 'jain' &&
          dish.dietaryType !== 'eggetarian'
        ) {
          continue;
        }
      }

      if (excludeAllergens.length > 0 && dish.allergens.some((a) => excludeAllergens.includes(a))) {
        continue;
      }

      if (q) {
        const hay = `${dish.id} ${dish.name} ${dish.category} ${restaurant.name} ${restaurant.cuisines.join(' ')}`.toLowerCase();
        if (!hay.includes(q)) continue;
      }

      results.push({ ...dish, restaurant });
    }

    const limit = Math.max(1, Math.min(200, Math.floor(Number(params.limit) || 60)));
    return results.slice(0, limit);
  }
}

export const catalogStore = new CatalogStore();
