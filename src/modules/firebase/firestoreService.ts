import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore';
import type { OrderRecord, UserProfile } from '../../shared/types';
import {
  db,
  handleFirestoreError,
  isFirebaseConfigured,
  OperationType,
} from './firebaseClient';

export async function fetchUserProfile(uid: string): Promise<UserProfile | null> {
  if (!isFirebaseConfigured || !db) return null;
  const path = `users/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'users', uid));
    if (!snap.exists()) return null;
    const data = snap.data();
    return {
      uid: String(data.uid || uid),
      fullName: String(data.fullName || ''),
      email: String(data.email || ''),
      phone: String(data.phone || ''),
      city: String(data.city || 'Bengaluru'),
      deliveryAddressLine: String(data.deliveryAddressLine || ''),
      deliveryLandmark: String(data.deliveryLandmark || ''),
      pincode: String(data.pincode || ''),
      dietaryPreference: data.dietaryPreference || 'veg',
      allergens: Array.isArray(data.allergens) ? data.allergens : [],
      defaultBudgetInr: Number(data.defaultBudgetInr) || 600,
      persistenceMode: 'firestore',
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function persistUserProfile(profile: UserProfile): Promise<UserProfile> {
  if (!isFirebaseConfigured || !db) {
    throw new Error(
      'Firestore is not provisioned yet. Saved only as a local session draft until Firebase is connected.',
    );
  }
  const path = `users/${profile.uid}`;
  try {
    const ref = doc(db, 'users', profile.uid);
    const existing = await getDoc(ref);
    if (existing.exists()) {
      await setDoc(
        ref,
        {
          fullName: profile.fullName.trim().slice(0, 120),
          phone: profile.phone.trim().slice(0, 20),
          city: profile.city.trim().slice(0, 80),
          deliveryAddressLine: profile.deliveryAddressLine.trim().slice(0, 240),
          deliveryLandmark: profile.deliveryLandmark.trim().slice(0, 120),
          pincode: profile.pincode.trim().slice(0, 6),
          dietaryPreference: profile.dietaryPreference,
          allergens: profile.allergens.slice(0, 16),
          defaultBudgetInr: Math.max(100, Math.min(50000, Number(profile.defaultBudgetInr) || 600)),
          updatedAt: serverTimestamp(),
        },
        { merge: true },
      );
    } else {
      await setDoc(ref, {
        uid: profile.uid,
        fullName: profile.fullName.trim().slice(0, 120),
        email: profile.email.trim().slice(0, 254),
        phone: profile.phone.trim().slice(0, 20),
        city: profile.city.trim().slice(0, 80),
        deliveryAddressLine: profile.deliveryAddressLine.trim().slice(0, 240),
        deliveryLandmark: profile.deliveryLandmark.trim().slice(0, 120),
        pincode: profile.pincode.trim().slice(0, 6),
        dietaryPreference: profile.dietaryPreference,
        allergens: profile.allergens.slice(0, 16),
        defaultBudgetInr: Math.max(100, Math.min(50000, Number(profile.defaultBudgetInr) || 600)),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return { ...profile, persistenceMode: 'firestore' };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function fetchUserOrdersFromFirestore(uid: string): Promise<OrderRecord[]> {
  if (!isFirebaseConfigured || !db) return [];
  const path = `users/${uid}/orders`;
  try {
    const q = query(collection(db, path), where('userId', '==', uid), limit(50));
    const snapshot = await getDocs(q);
    return snapshot.docs.map((docSnap) => {
      const data = docSnap.data();
      return {
        orderId: String(data.orderId || docSnap.id),
        userId: String(data.userId || uid),
        restaurantId: String(data.restaurantId || ''),
        restaurantName: String(data.restaurantName || ''),
        status: data.status || 'received',
        subtotalInr: Number(data.subtotalInr) || 0,
        gstInr: Number(data.gstInr) || 0,
        deliveryFeeInr: Number(data.deliveryFeeInr) || 0,
        totalInr: Number(data.totalInr) || 0,
        deliveryAddressSnapshot: String(data.deliveryAddressSnapshot || ''),
        dietaryValidationPassed: Boolean(data.dietaryValidationPassed),
        estimatedDeliveryMin: Number(data.estimatedDeliveryMin) || 35,
        items: [],
        createdAt: String(data.createdAt?.toDate?.()?.toISOString?.() || ''),
        updatedAt: String(data.updatedAt?.toDate?.()?.toISOString?.() || ''),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}
