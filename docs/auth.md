# KisanSathi – Phase 2: Firebase Authentication System

## Architecture Overview

- **Frontend (`web/`):**
  - `web/src/config/firebase.ts`: Initializes the Firebase Web SDK using `VITE_FIREBASE_*` environment variables when configured.
  - `web/src/services/authService.ts`: Wraps Google Popup Sign-In, Phone OTP (`RecaptchaVerifier` + `signInWithPhoneNumber` + `confirm`), single `onAuthStateChanged` subscription, and `signOut`.
  - `web/src/stores/authStore.ts`: Zustand store tracking `status` (`loading | authenticated | guest | unauthenticated`), `user`, `isGuest`, `isSubmitting`, `error`, `pendingPhoneAuth`, and in-memory `verifiedBackendProfile`.
  - `web/src/services/guestStorage.ts`: Isolates guest session state and device-only local workspace keys (`kisansathi:guest:*`) without syncing to the cloud or deleting local guest data on logout.
  - `web/src/components/auth/RouteGuards.tsx`: `ProtectedRoute` shows a loading screen while Firebase restores the session, redirects unauthenticated visitors to `/login`, and prevents stale protected content on browser Back navigation after logout.
- **Backend (`api/`):**
  - `api/_app/firebase_admin.py`: Lazily initializes `firebase-admin` from `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, and `FIREBASE_PRIVATE_KEY` (or `GOOGLE_APPLICATION_CREDENTIALS`) and verifies Firebase ID tokens via `firebase_admin.auth.verify_id_token`.
  - `api/_app/auth.py`: Reusable `get_current_user` FastAPI dependency extracting the `Authorization: Bearer <token>` header and returning `401` on missing, invalid, expired, or revoked tokens.
  - `api/_app/routes/auth.py`: Implements `GET /api/v1/me`, returning verified Firebase claims (`VerifiedUserResponse`) without creating database user rows yet (Phase 3).
