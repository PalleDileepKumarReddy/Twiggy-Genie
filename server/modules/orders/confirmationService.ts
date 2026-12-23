import crypto from 'crypto';
import type {
  CartItem,
  ConfirmationStatus,
  OrderConfirmationRecord,
  ValidationResult,
} from '../../../src/shared/types.ts';
import { catalogStore } from '../database/datasetStore.ts';
import {
  HIGH_VALUE_CONFIRMATION_THRESHOLD_INR,
  validateCartItems,
  type ProfileConstraints,
} from '../validation/dietaryValidator.ts';

export const CONFIRMATION_TTL_MS = 5 * 60 * 1000; // 5 minutes
const MAX_STORED_CONFIRMATIONS = 500;

interface StoredConfirmation extends OrderConfirmationRecord {
  uid: string;
}

const confirmationStore = new Map<string, StoredConfirmation>();

function toPublicRecord(entry: StoredConfirmation): OrderConfirmationRecord {
  const { uid: _uid, ...pub } = entry;
  return pub;
}

function pruneStoreIfNeeded(): void {
  if (confirmationStore.size <= MAX_STORED_CONFIRMATIONS) return;
  const now = Date.now();
  for (const [id, entry] of confirmationStore.entries()) {
    if (
      entry.status === 'expired' ||
      entry.status === 'invalidated' ||
      entry.status === 'consumed' ||
      Date.parse(entry.expiresAt) < now
    ) {
      confirmationStore.delete(id);
    }
  }
  if (confirmationStore.size > MAX_STORED_CONFIRMATIONS) {
    const oldest = Array.from(confirmationStore.keys()).slice(
      0,
      confirmationStore.size - MAX_STORED_CONFIRMATIONS,
    );
    for (const key of oldest) confirmationStore.delete(key);
  }
}

function applyLazyExpiry(entry: StoredConfirmation): StoredConfirmation {
  if (
    (entry.status === 'pending' ||
      entry.status === 'awaiting_high_value_confirm' ||
      entry.status === 'confirmed') &&
    Date.now() > Date.parse(entry.expiresAt)
  ) {
    entry.status = 'expired';
    entry.invalidatedReason = 'Confirmation ID expired after 5 minutes.';
  }
  return entry;
}

/**
 * Computes a deterministic SHA-256 hash binding a Confirmation ID to the exact
 * user, authoritative catalog prices, quantities, dietary/allergen profile, and delivery address.
 */
export function computeCartHash(
  uid: string,
  items: CartItem[],
  profile: ProfileConstraints,
  deliveryAddress: string,
): string {
  const normalizedItems = items
    .map((item) => {
      const authoritativeDish = catalogStore.getDishById(item.dish.id);
      const unitPrice = authoritativeDish?.priceInr ?? item.dish.priceInr;
      const qty = Math.max(1, Math.min(50, Math.floor(Number(item.quantity) || 1)));
      return {
        dishId: item.dish.id,
        restaurantId: authoritativeDish?.restaurantId ?? item.restaurantId,
        quantity: qty,
        unitPriceInr: unitPrice,
      };
    })
    .sort((a, b) => a.dishId.localeCompare(b.dishId));

  const payload = JSON.stringify({
    uid: uid || 'guest',
    items: normalizedItems,
    deliveryAddress: deliveryAddress.trim().toLowerCase().replace(/\s+/g, ' '),
    dietaryPreference: profile.dietaryPreference,
    allergens: [...profile.allergens].sort(),
  });

  return crypto.createHash('sha256').update(payload).digest('hex');
}

function mintOpaqueConfirmationId(): string {
  return `conf_${crypto.randomBytes(12).toString('base64url')}`;
}

export interface ConfirmationActionResult {
  ok: boolean;
  httpStatus: number;
  errorCode?: string;
  message: string;
  confirmation?: OrderConfirmationRecord;
  validation?: ValidationResult;
}

/**
 * Step 1: Validates cart against authoritative catalog rules and issues a short-lived
 * Confirmation ID. High-value orders (> ₹2,000) require an explicit secondary confirm step.
 */
export function issueOrderConfirmation(
  uid: string,
  items: CartItem[],
  profile: ProfileConstraints,
  deliveryAddress: string,
): ConfirmationActionResult {
  if (!Array.isArray(items) || items.length === 0) {
    return {
      ok: false,
      httpStatus: 400,
      errorCode: 'EMPTY_CART',
      message: 'Your bag is empty. Add dishes before generating a confirmation ID.',
    };
  }

  if (!deliveryAddress || deliveryAddress.trim().length < 8) {
    return {
      ok: false,
      httpStatus: 400,
      errorCode: 'MISSING_DELIVERY_ADDRESS',
      message: 'Add a complete delivery address in Account before creating a confirmation ID.',
    };
  }

  const validation = validateCartItems(
    items,
    profile,
    (id) => catalogStore.getDishById(id),
    (id) => catalogStore.getRestaurantById(id),
  );

  if (!validation.safe) {
    return {
      ok: false,
      httpStatus: 422,
      errorCode: 'DIETARY_OR_ALLERGEN_VIOLATION',
      message:
        'Confirmation ID blocked by backend safety validation. Resolve flagged items in your bag first.',
      validation,
    };
  }

  // Invalidate any prior active IDs belonging to the same user so stale approvals cannot linger
  for (const existing of confirmationStore.values()) {
    if (
      existing.uid === uid &&
      (existing.status === 'pending' ||
        existing.status === 'awaiting_high_value_confirm' ||
        existing.status === 'confirmed')
    ) {
      existing.status = 'invalidated';
      existing.invalidatedReason = 'Superseded by a newer confirmation request.';
    }
  }

  pruneStoreIfNeeded();

  const now = Date.now();
  const cartHash = computeCartHash(uid, items, profile, deliveryAddress);
  const requiresExtraConfirmation =
    validation.estimatedTotalInr > HIGH_VALUE_CONFIRMATION_THRESHOLD_INR;
  const itemCount = items.reduce(
    (sum, item) => sum + Math.max(1, Math.min(50, Math.floor(Number(item.quantity) || 1))),
    0,
  );

  const entry: StoredConfirmation = {
    confirmationId: mintOpaqueConfirmationId(),
    uid,
    status: 'pending',
    cartHash,
    estimatedTotalInr: validation.estimatedTotalInr,
    itemCount,
    deliveryAddressSnapshot: deliveryAddress.trim(),
    requiresExtraConfirmation,
    highValueConfirmed: false,
    createdAt: new Date(now).toISOString(),
    expiresAt: new Date(now + CONFIRMATION_TTL_MS).toISOString(),
    validation,
  };

  confirmationStore.set(entry.confirmationId, entry);

  return {
    ok: true,
    httpStatus: 201,
    message: requiresExtraConfirmation
      ? `Confirmation ID issued. Total ₹${validation.estimatedTotalInr} exceeds ₹${HIGH_VALUE_CONFIRMATION_THRESHOLD_INR}, so two explicit confirmations are required.`
      : 'Confirmation ID issued and valid for 5 minutes. Confirm the summary to proceed.',
    confirmation: toPublicRecord(entry),
    validation,
  };
}

export function getOrderConfirmation(
  confirmationId: string,
  uid: string,
): ConfirmationActionResult {
  const entry = confirmationStore.get(confirmationId);
  if (!entry || entry.uid !== uid) {
    return {
      ok: false,
      httpStatus: 404,
      errorCode: 'CONFIRMATION_NOT_FOUND',
      message: 'Confirmation ID not found.',
    };
  }
  applyLazyExpiry(entry);
  return {
    ok: true,
    httpStatus: 200,
    message: `Confirmation status: ${entry.status}.`,
    confirmation: toPublicRecord(entry),
  };
}

/**
 * Step 2: Advances a pending Confirmation ID.
 * - For orders <= ₹2,000: pending -> confirmed.
 * - For orders > ₹2,000: pending -> awaiting_high_value_confirm -> confirmed (requires confirmHighValue: true).
 * Any mutation to cart contents, prices, profile rules, or delivery address immediately invalidates the ID.
 */
export function advanceOrderConfirmation(
  confirmationId: string,
  uid: string,
  items: CartItem[],
  profile: ProfileConstraints,
  deliveryAddress: string,
  confirmHighValue = false,
): ConfirmationActionResult {
  const entry = confirmationStore.get(confirmationId);
  if (!entry || entry.uid !== uid) {
    return {
      ok: false,
      httpStatus: 404,
      errorCode: 'CONFIRMATION_NOT_FOUND',
      message: 'Confirmation ID not found. Re-validate your bag to issue a new one.',
    };
  }

  applyLazyExpiry(entry);

  if (entry.status === 'expired') {
    return {
      ok: false,
      httpStatus: 410,
      errorCode: 'CONFIRMATION_EXPIRED',
      message: 'This Confirmation ID has expired. Re-validate your bag to generate a new ID.',
      confirmation: toPublicRecord(entry),
    };
  }

  if (entry.status === 'consumed') {
    return {
      ok: false,
      httpStatus: 409,
      errorCode: 'CONFIRMATION_ALREADY_CONSUMED',
      message: 'This Confirmation ID has already been used.',
      confirmation: toPublicRecord(entry),
    };
  }

  if (entry.status === 'invalidated') {
    return {
      ok: false,
      httpStatus: 409,
      errorCode: 'CONFIRMATION_INVALIDATED',
      message:
        entry.invalidatedReason || 'This Confirmation ID was invalidated. Issue a fresh one.',
      confirmation: toPublicRecord(entry),
    };
  }

  // Verify the live cart & address still match the approved hash
  const currentHash = computeCartHash(uid, items, profile, deliveryAddress);
  if (currentHash !== entry.cartHash) {
    entry.status = 'invalidated';
    entry.invalidatedReason =
      'Cart items, quantities, prices, dietary rules, or delivery address changed after issuance.';
    return {
      ok: false,
      httpStatus: 409,
      errorCode: 'CART_MUTATED',
      message: entry.invalidatedReason,
      confirmation: toPublicRecord(entry),
    };
  }

  if (entry.status === 'confirmed') {
    return {
      ok: true,
      httpStatus: 200,
      message: 'Confirmation ID is already confirmed and ready for checkout.',
      confirmation: toPublicRecord(entry),
    };
  }

  if (entry.status === 'pending') {
    if (entry.requiresExtraConfirmation) {
      entry.status = 'awaiting_high_value_confirm';
      return {
        ok: true,
        httpStatus: 200,
        message: `First confirmation recorded. Because ₹${entry.estimatedTotalInr} exceeds ₹${HIGH_VALUE_CONFIRMATION_THRESHOLD_INR}, complete the secondary high-value confirmation.`,
        confirmation: toPublicRecord(entry),
      };
    }

    entry.status = 'confirmed';
    entry.confirmedAt = new Date().toISOString();
    return {
      ok: true,
      httpStatus: 200,
      message: 'Order summary confirmed. Ready to submit checkout.',
      confirmation: toPublicRecord(entry),
    };
  }

  // awaiting_high_value_confirm
  if (!confirmHighValue) {
    return {
      ok: false,
      httpStatus: 428,
      errorCode: 'HIGH_VALUE_CONFIRMATION_REQUIRED',
      message: `Explicit secondary confirmation is required for orders exceeding ₹${HIGH_VALUE_CONFIRMATION_THRESHOLD_INR}.`,
      confirmation: toPublicRecord(entry),
    };
  }

  entry.highValueConfirmed = true;
  entry.status = 'confirmed';
  entry.confirmedAt = new Date().toISOString();

  return {
    ok: true,
    httpStatus: 200,
    message: 'Secondary high-value confirmation complete. Ready to submit checkout.',
    confirmation: toPublicRecord(entry),
  };
}

/**
 * Step 3: Single-use atomic verification + consumption at checkout.
 * Prevents replay attacks, stale approvals, or unconfirmed order submission.
 */
export function verifyAndConsumeConfirmation(
  confirmationId: string,
  uid: string,
  items: CartItem[],
  profile: ProfileConstraints,
  deliveryAddress: string,
): ConfirmationActionResult {
  const entry = confirmationStore.get(confirmationId);
  if (!entry || entry.uid !== uid) {
    return {
      ok: false,
      httpStatus: 404,
      errorCode: 'CONFIRMATION_NOT_FOUND',
      message: 'Confirmation ID not found. Re-validate your bag to issue a new ID.',
    };
  }

  applyLazyExpiry(entry);

  if (entry.status === 'expired') {
    return {
      ok: false,
      httpStatus: 410,
      errorCode: 'CONFIRMATION_EXPIRED',
      message: 'Confirmation ID expired. Re-validate your bag to generate a fresh ID.',
      confirmation: toPublicRecord(entry),
    };
  }

  if (entry.status === 'consumed') {
    return {
      ok: false,
      httpStatus: 409,
      errorCode: 'CONFIRMATION_ALREADY_CONSUMED',
      message: 'Replay blocked: this Confirmation ID has already been consumed.',
      confirmation: toPublicRecord(entry),
    };
  }

  if (entry.status === 'invalidated') {
    return {
      ok: false,
      httpStatus: 409,
      errorCode: 'CONFIRMATION_INVALIDATED',
      message: entry.invalidatedReason || 'Confirmation ID was invalidated.',
      confirmation: toPublicRecord(entry),
    };
  }

  const currentHash = computeCartHash(uid, items, profile, deliveryAddress);
  if (currentHash !== entry.cartHash) {
    entry.status = 'invalidated';
    entry.invalidatedReason =
      'Cart or delivery details changed after confirmation. Re-validate to issue a new Confirmation ID.';
    return {
      ok: false,
      httpStatus: 409,
      errorCode: 'CART_MUTATED',
      message: entry.invalidatedReason,
      confirmation: toPublicRecord(entry),
    };
  }

  const expectedStatus: ConfirmationStatus = 'confirmed';
  if (entry.status !== expectedStatus) {
    return {
      ok: false,
      httpStatus: 428,
      errorCode:
        entry.status === 'awaiting_high_value_confirm'
          ? 'HIGH_VALUE_CONFIRMATION_REQUIRED'
          : 'CONFIRMATION_NOT_CONFIRMED',
      message:
        entry.status === 'awaiting_high_value_confirm'
          ? `Order exceeds ₹${HIGH_VALUE_CONFIRMATION_THRESHOLD_INR} and still needs explicit secondary confirmation.`
          : 'Confirm the order summary before submitting checkout.',
      confirmation: toPublicRecord(entry),
    };
  }

  entry.status = 'consumed';
  entry.consumedAt = new Date().toISOString();

  return {
    ok: true,
    httpStatus: 200,
    message: 'Confirmation ID verified and consumed (single-use).',
    confirmation: toPublicRecord(entry),
  };
}

export function invalidateOrderConfirmation(
  confirmationId: string,
  uid: string,
  reason = 'Invalidated due to cart or address update.',
): ConfirmationActionResult {
  const entry = confirmationStore.get(confirmationId);
  if (!entry || entry.uid !== uid) {
    return {
      ok: false,
      httpStatus: 404,
      errorCode: 'CONFIRMATION_NOT_FOUND',
      message: 'Confirmation ID not found.',
    };
  }
  if (entry.status !== 'consumed') {
    entry.status = 'invalidated';
    entry.invalidatedReason = reason;
  }
  return {
    ok: true,
    httpStatus: 200,
    message: 'Confirmation ID invalidated.',
    confirmation: toPublicRecord(entry),
  };
}
