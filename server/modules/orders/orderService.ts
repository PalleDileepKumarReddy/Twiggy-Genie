import type { CartItem, OrderRecord } from '../../../src/shared/types.ts';
import { serverConfig } from '../../config/env.ts';
import { catalogStore } from '../database/datasetStore.ts';
import {
  validateCartItems,
  type ProfileConstraints,
} from '../validation/dietaryValidator.ts';

export interface PlaceOrderAttemptResult {
  allowed: boolean;
  httpStatus: number;
  errorCode?: string;
  message: string;
  validation?: ReturnType<typeof validateCartItems>;
}

export function getOrderServiceAvailability(): {
  enabled: boolean;
  reason: string;
} {
  if (!serverConfig.firebaseProjectId) {
    return {
      enabled: false,
      reason:
        'Live order placement requires Firebase Firestore provisioning and a connected payment/fulfillment provider. Fake order placement is disabled.',
    };
  }

  return {
    enabled: false,
    reason:
      'Firebase project ID detected, but payment capture and restaurant fulfillment webhooks are not yet connected. Fake order placement is disabled.',
  };
}

/**
 * Order history loader boundary — never returns fabricated orders.
 */
export async function listOrdersForUser(_uid: string): Promise<{
  orders: OrderRecord[];
  backendConnected: boolean;
  message: string;
}> {
  return {
    orders: [],
    backendConnected: Boolean(serverConfig.firebaseProjectId),
    message: serverConfig.firebaseProjectId
      ? 'No live orders found for this account.'
      : 'Firestore order storage is not provisioned yet. Connect Firebase to load persistent order history and live tracking.',
  };
}

/**
 * Strictly validates cart safety first, then refuses fake order creation when
 * persistent fulfillment backend is not live.
 */
export function attemptOrderPlacement(
  items: CartItem[],
  profile: ProfileConstraints,
  deliveryAddress: string,
): PlaceOrderAttemptResult {
  if (!Array.isArray(items) || items.length === 0) {
    return {
      allowed: false,
      httpStatus: 400,
      errorCode: 'EMPTY_CART',
      message: 'Your bag is empty. Add dishes before checking out.',
    };
  }

  if (!deliveryAddress || deliveryAddress.trim().length < 8) {
    return {
      allowed: false,
      httpStatus: 400,
      errorCode: 'MISSING_DELIVERY_ADDRESS',
      message: 'Please provide a complete delivery address in your profile before checkout.',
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
      allowed: false,
      httpStatus: 422,
      errorCode: 'DIETARY_OR_ALLERGEN_VIOLATION',
      message: 'Order blocked by backend dietary/allergen safety validation. Resolve flagged items in your bag.',
      validation,
    };
  }

  const availability = getOrderServiceAvailability();
  if (!availability.enabled) {
    return {
      allowed: false,
      httpStatus: 503,
      errorCode: 'ORDER_BACKEND_NOT_CONNECTED',
      message: availability.reason,
      validation,
    };
  }

  return {
    allowed: false,
    httpStatus: 503,
    errorCode: 'ORDER_BACKEND_NOT_CONNECTED',
    message: 'Order fulfillment provider not wired.',
    validation,
  };
}
