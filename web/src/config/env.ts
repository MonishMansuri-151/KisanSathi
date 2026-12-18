/**
 * Public frontend configuration.
 * Only non-secret VITE_* variables may be read here.
 * API requests always use relative paths so Vite dev proxy and Vercel
 * single-domain routing share the exact same URL structure.
 */
const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY?.trim() || '',
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN?.trim() || '',
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID?.trim() || '',
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET?.trim() || '',
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID?.trim() || '',
  appId: import.meta.env.VITE_FIREBASE_APP_ID?.trim() || '',
} as const;

const isFirebaseConfigured = Boolean(
  firebaseConfig.apiKey &&
    firebaseConfig.authDomain &&
    firebaseConfig.projectId &&
    firebaseConfig.appId
);

export const env = {
  appName: import.meta.env.VITE_APP_NAME?.trim() || 'KisanSathi',
  apiBasePath: '/api',
  firebase: firebaseConfig,
  isFirebaseConfigured,
} as const;
