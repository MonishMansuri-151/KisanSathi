import { getApp, getApps, initializeApp, type FirebaseApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider, type Auth } from 'firebase/auth';
import { env } from './env';

let firebaseApp: FirebaseApp | null = null;
let firebaseAuth: Auth | null = null;

if (env.isFirebaseConfigured) {
  firebaseApp = getApps().length > 0 ? getApp() : initializeApp(env.firebase);
  firebaseAuth = getAuth(firebaseApp);
}

const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export { firebaseApp, firebaseAuth, googleProvider };
export const isFirebaseConfigured = env.isFirebaseConfigured;
