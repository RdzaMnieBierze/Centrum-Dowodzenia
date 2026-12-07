import { getApps, initializeApp } from 'firebase/app';
import {
  GoogleAuthProvider,
  getAuth,
  onIdTokenChanged,
  signInWithPopup,
  signOut,
  type Auth,
  type User,
} from 'firebase/auth';
import { doc, getFirestore, onSnapshot, type Firestore, type Unsubscribe } from 'firebase/firestore';

const env = import.meta.env;
const firebaseConfig = {
  apiKey: env.VITE_FIREBASE_API_KEY ?? '',
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN ?? '',
  projectId: env.VITE_FIREBASE_PROJECT_ID ?? '',
  storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET ?? '',
  messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID ?? '',
  appId: env.VITE_FIREBASE_APP_ID ?? '',
};

export const firebaseEnabled = Boolean(
  firebaseConfig.apiKey && firebaseConfig.authDomain && firebaseConfig.projectId && firebaseConfig.appId,
);

const firebaseApp = firebaseEnabled
  ? (getApps()[0] ?? initializeApp(firebaseConfig))
  : null;

export const firebaseAuth: Auth | null = firebaseApp ? getAuth(firebaseApp) : null;
const firestore: Firestore | null = firebaseApp ? getFirestore(firebaseApp) : null;
export const firebaseHouseholdId = env.VITE_FIREBASE_HOUSEHOLD_ID ?? '';

export function watchIdToken(callback: (user: User | null) => void): Unsubscribe {
  if (!firebaseAuth) return () => undefined;
  return onIdTokenChanged(firebaseAuth, callback);
}

export async function signInWithGoogle() {
  if (!firebaseAuth) throw new Error('Firebase Authentication nie jest skonfigurowane');
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  return signInWithPopup(firebaseAuth, provider);
}

export async function signOutFromFirebase() {
  if (firebaseAuth) await signOut(firebaseAuth);
}

export function subscribeToProfileSync(profileId: string | number, callback: () => void): Unsubscribe {
  if (!firestore || !firebaseHouseholdId) return () => undefined;
  const profileUnsubscribe = onSnapshot(
    doc(firestore, 'households', firebaseHouseholdId, 'sync', String(profileId)),
    () => callback(),
  );
  const householdUnsubscribe = onSnapshot(
    doc(firestore, 'households', firebaseHouseholdId, 'sync', 'household'),
    () => callback(),
  );
  return () => {
    profileUnsubscribe();
    householdUnsubscribe();
  };
}
