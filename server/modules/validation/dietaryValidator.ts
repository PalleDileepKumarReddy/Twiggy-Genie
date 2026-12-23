import type {
  AllergenKey,
  CartItem,
  DietaryPreference,
  DietaryViolation,
  Dish,
  Restaurant,
  ValidationResult,
} from '../../../src/shared/types.ts';
import { ALLERGEN_LABELS } from '../../../src/shared/types.ts';

export interface ProfileConstraints {
  dietaryPreference: DietaryPreference;
  allergens: AllergenKey[];
  defaultBudgetInr: number;
  city: string;
}

export const HIGH_VALUE_CONFIRMATION_THRESHOLD_INR = 2000;

/**
 * Deterministic backend dietary compatibility matrix.
 * AI outputs are never allowed to bypass this check.
 */
function isDietaryCompatible(
  userPref: DietaryPreference,
  dishType: DietaryPreference,
): boolean {
  switch (userPref) {
    case 'jain':
      return dishType === 'jain';
    case 'veg':
      return dishType === 'veg' || dishType === 'jain';
    case 'eggetarian':
      return dishType === 'veg' || dishType === 'jain' || dishType === 'eggetarian';
    case 'nonveg':
      return true;
    default:
      return false;
  }
}

export function validateSingleDish(
  dish: Dish,
  profile: ProfileConstraints,
  extraExcludedAllergens: AllergenKey[] = [],
  restaurant?: Restaurant,
): { violations: DietaryViolation[]; warnings: DietaryViolation[] } {
  const violations: DietaryViolation[] = [];
  const warnings: DietaryViolation[] = [];

  if (restaurant && !restaurant.isOpen) {
    violations.push({
      code: 'RESTAURANT_CLOSED',
      severity: 'block',
      dishId: dish.id,
      dishName: dish.name,
      message: `${restaurant.name} is currently closed and cannot accept orders.`,
    });
  }

  if (!dish.isAvailable) {
    violations.push({
      code: 'DISH_UNAVAILABLE',
      severity: 'block',
      dishId: dish.id,
      dishName: dish.name,
      message: `${dish.name} is currently marked unavailable by the restaurant.`,
    });
  }

  if (!isDietaryCompatible(profile.dietaryPreference, dish.dietaryType)) {
    violations.push({
      code: 'DIETARY_MISMATCH',
      severity: 'block',
      dishId: dish.id,
      dishName: dish.name,
      message: `${dish.name} is classified as "${dish.dietaryType}", which violates your "${profile.dietaryPreference}" dietary preference.`,
    });
  }

  if (profile.dietaryPreference === 'jain') {
    if (dish.containsOnionGarlic || dish.jainFriendly === false) {
      violations.push({
        code: 'JAIN_ONION_GARLIC',
        severity: 'block',
        dishId: dish.id,
        dishName: dish.name,
        message: `${dish.name} is not Jain-friendly and is blocked under Jain dietary rules.`,
      });
    }
    if (dish.containsRootVegetables) {
      violations.push({
        code: 'JAIN_ROOT_VEG',
        severity: 'block',
        dishId: dish.id,
        dishName: dish.name,
        message: `${dish.name} contains root vegetables and is blocked under Jain dietary rules.`,
      });
    }
  }

  const excludedSet = new Set<AllergenKey>([
    ...profile.allergens,
    ...extraExcludedAllergens,
  ]);

  const conflictingAllergens = dish.allergens.filter((a) => excludedSet.has(a));
  if (conflictingAllergens.length > 0) {
    const names = conflictingAllergens.map((a) => ALLERGEN_LABELS[a] || a).join(', ');
    violations.push({
      code: 'ALLERGEN_CONFLICT',
      severity: 'block',
      dishId: dish.id,
      dishName: dish.name,
      message: `${dish.name} contains restricted allergen(s): ${names}.`,
    });
  }

  if (excludedSet.size > 0 && dish.allergenVerificationSource === 'unverified') {
    warnings.push({
      code: 'ALLERGEN_UNVERIFIED',
      severity: 'warning',
      dishId: dish.id,
      dishName: dish.name,
      message: `Allergen metadata for ${dish.name} is marked unverified. Confirm directly with the kitchen before ordering.`,
    });
  }

  return { violations, warnings };
}

export function validateCartItems(
  items: CartItem[],
  profile: ProfileConstraints,
  resolveDish?: (dishId: string) => Dish | undefined,
  resolveRestaurant?: (restaurantId: string) => Restaurant | undefined,
): ValidationResult {
  const violations: DietaryViolation[] = [];
  const warnings: DietaryViolation[] = [];
  const passedDishIds: string[] = [];
  const blockedDishIds: string[] = [];

  let subtotalInr = 0;

  for (const item of items) {
    const authoritativeDish = resolveDish ? resolveDish(item.dish.id) : undefined;
    const dishToCheck = authoritativeDish ?? item.dish;
    const restaurant = resolveRestaurant
      ? resolveRestaurant(dishToCheck.restaurantId)
      : undefined;

    if (!authoritativeDish) {
      warnings.push({
        code: 'ALLERGEN_UNVERIFIED',
        severity: 'warning',
        dishId: item.dish.id,
        dishName: item.dish.name,
        message: `Dish ${item.dish.name} could not be cross-referenced against the authoritative catalog record.`,
      });
    }

    const quantity = Math.max(1, Math.min(50, Math.floor(Number(item.quantity) || 1)));
    subtotalInr += dishToCheck.priceInr * quantity;

    const result = validateSingleDish(dishToCheck, profile, [], restaurant);
    violations.push(...result.violations);
    warnings.push(...result.warnings);

    if (result.violations.length > 0) {
      blockedDishIds.push(dishToCheck.id);
    } else {
      passedDishIds.push(dishToCheck.id);
    }
  }

  const gstInr = Math.round(subtotalInr * 0.05);
  const deliveryFeeInr = subtotalInr > 0 ? 40 : 0;
  const estimatedTotalInr = subtotalInr + gstInr + deliveryFeeInr;

  if (profile.defaultBudgetInr > 0 && estimatedTotalInr > profile.defaultBudgetInr) {
    warnings.push({
      code: 'BUDGET_EXCEEDED',
      severity: 'warning',
      dishId: 'cart',
      dishName: 'Cart Total',
      message: `Estimated total ₹${estimatedTotalInr} exceeds your default budget of ₹${profile.defaultBudgetInr}.`,
    });
  }

  const requiresExtraConfirmation = estimatedTotalInr > HIGH_VALUE_CONFIRMATION_THRESHOLD_INR;
  if (requiresExtraConfirmation) {
    warnings.push({
      code: 'HIGH_VALUE_CONFIRMATION',
      severity: 'warning',
      dishId: 'cart',
      dishName: 'High-value order',
      message: `Estimated total ₹${estimatedTotalInr} exceeds ₹${HIGH_VALUE_CONFIRMATION_THRESHOLD_INR}. Explicit secondary confirmation is required before ordering.`,
    });
  }

  return {
    safe: violations.length === 0,
    requiresExtraConfirmation,
    checkedAt: new Date().toISOString(),
    profileApplied: {
      dietaryPreference: profile.dietaryPreference,
      allergens: profile.allergens,
      defaultBudgetInr: profile.defaultBudgetInr,
      city: profile.city,
    },
    estimatedTotalInr,
    violations,
    warnings,
    passedDishIds,
    blockedDishIds,
  };
}
