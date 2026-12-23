import { serverConfig } from '../../config/env.ts';

export interface FirestoreRepositoryStatus {
  configured: boolean;
  projectId: string | null;
  collections: string[];
  reason: string;
}

/**
 * Integration boundary for Firestore persistence.
 * Keeps database provisioning and repository contracts isolated from routes, AI agent, and UI.
 *
 * NOTE: Client-side Firebase SDK is used with hardened Firestore Security Rules (`firestore.rules`).
 * Server-side Firestore writes via Admin SDK require IAM on a user-owned Firebase project.
 */
export function getFirestoreRepositoryStatus(): FirestoreRepositoryStatus {
  if (!serverConfig.firebaseProjectId) {
    return {
      configured: false,
      projectId: null,
      collections: [
        'users/{userId}',
        'users/{userId}/orders/{orderId}',
        'users/{userId}/orders/{orderId}/items/{itemId}',
        'restaurants/{restaurantId}',
        'restaurants/{restaurantId}/dishes/{dishId}',
      ],
      reason:
        'Firebase project is not yet provisioned (ProvisionFirebase returned Precondition check failed). Configure Firebase web credentials to enable persistent Firestore storage.',
    };
  }

  return {
    configured: true,
    projectId: serverConfig.firebaseProjectId,
    collections: [
      'users/{userId}',
      'users/{userId}/orders/{orderId}',
      'users/{userId}/orders/{orderId}/items/{itemId}',
      'restaurants/{restaurantId}',
      'restaurants/{restaurantId}/dishes/{dishId}',
    ],
    reason: 'Firebase project identifier detected. Verify security rules deployment before enabling live order writes.',
  };
}
