import {
  createUserWithEmailAndPassword,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import { auth, isFirebaseConfigured } from './firebaseClient';

export function subscribeToAuth(callback: (user: User | null) => void): () => void {
  if (!isFirebaseConfigured || !auth) {
    callback(null);
    return () => {};
  }
  return onAuthStateChanged(auth, callback);
}

function assertAuthReady() {
  if (!isFirebaseConfigured || !auth) {
    throw new Error(
      'Firebase Authentication is not provisioned yet. Provision Firebase or configure VITE_FIREBASE_* environment variables to enable live sign-in.',
    );
  }
  return auth;
}

export async function registerWithEmail(
  fullName: string,
  email: string,
  password: string,
): Promise<User> {
  const instance = assertAuthReady();
  const credential = await createUserWithEmailAndPassword(instance, email.trim(), password);
  if (fullName.trim()) {
    await updateProfile(credential.user, { displayName: fullName.trim() });
  }
  return credential.user;
}

export async function loginWithEmail(email: string, password: string): Promise<User> {
  const instance = assertAuthReady();
  const credential = await signInWithEmailAndPassword(instance, email.trim(), password);
  return credential.user;
}

export async function loginWithGoogle(): Promise<User> {
  const instance = assertAuthReady();
  const provider = new GoogleAuthProvider();
  const credential = await signInWithPopup(instance, provider);
  return credential.user;
}

export async function logoutUser(): Promise<void> {
  if (!isFirebaseConfigured || !auth) return;
  await signOut(auth);
}
