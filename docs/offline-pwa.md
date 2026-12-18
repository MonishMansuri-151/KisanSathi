# KisanSathi – Phase 10: Offline PWA, Dexie IndexedDB & Sync Architecture

## 1. Progressive Web App (PWA) Configuration

KisanSathi uses `vite-plugin-pwa` with Workbox (`web/vite.config.ts`):

- **Manifest:** `name: "KisanSathi"`, `short_name: "KisanSathi"`, `theme_color: "#1B5E20"`, `background_color: "#FAF9F6"`, `display: "standalone"`, `start_url: "/"`, with PNG icons (`192x192`, `512x512`, `180x180` Apple touch) and SVG icon in `web/public/icons/`.
- **Installability:** Supported Chromium desktop/Android browsers and iOS Safari ("Add to Home Screen") can install the app shell after production build.
- **App Updates:** Configured with `registerType: "prompt"` and `PwaUpdateBanner.tsx` so users see a reload prompt when a new service worker version is available.
- **Offline Fallback:** `web/public/offline.html` is precached alongside the React app shell (`**/*.{js,css,html,ico,png,svg,woff2}`).
- **Service Worker Security Rules:**
  - `navigateFallbackDenylist: [/^\/api\//]` prevents SPA HTML fallback from masking backend API errors.
  - All authenticated/private APIs (`/api/v1/me`, `/api/v1/users`, `/api/v1/diagnoses`, `/api/v1/stt`, `/api/v1/admin`, `/api/v1/treatments/recommendations`, `/api/v1/marketplace/recommendations`), `/api/health`, and Firebase auth endpoints are forced to `NetworkOnly`—never cached by the service worker.

---

## 2. What Works Offline vs. What Requires Internet

| Capability | Offline Behavior | Online Requirement |
| --- | --- | --- |
| App shell & UI navigation | Precached via Workbox | First visit / updates |
| Live Gemini Crop Diagnosis | **Not available offline**; shows clear notice & allows queuing request | **Required** for Gemini Vision inference |
| Pending Diagnosis Queue | Saves compressed, EXIF-stripped images & metadata in IndexedDB | Submits automatically on reconnect |
| Previously viewed Diagnoses | Viewable from Dexie (`diagnoses` table scoped by account) | Initial cloud fetch or live creation |
| Treatment Knowledge | Cached responses shown with last-cached timestamp | Live backend query |
| Marketplace Products & Details | Cached snapshots shown with timestamp; **external Buy links disabled** | Live catalogue filtering & external purchase URLs |
| Weather & Spray Window | Cached snapshots shown with timestamp & **stale-data warning** when expired | Live Open-Meteo fetch & Refresh |

---

## 3. Dexie.js IndexedDB Schema (`web/src/db/database.ts`)

Database name: `kisansathi_offline_db` (schema version `2`):

1. `diagnoses`: `local_id, server_id, owner_scope, crop_name, condition_name, created_at, updated_at, sync_status, [owner_scope+created_at], [owner_scope+server_id]`
2. `pendingDiagnoses`: `queue_id, local_id, owner_scope, queue_status, created_at, [owner_scope+queue_status]`
3. `productCache`: `product_id, cached_at, last_updated_at, expires_at`
4. `treatmentCache`: `cache_key, condition_key, crop_name, language, cached_at, expires_at`
5. `weatherCache`: `location_key, fetched_at, expires_at`
6. `settings`: `key, updated_at`

- **Version 1 → Version 2 migration:** Adds `expires_at` index on `productCache` and `treatmentCache` and backfills expiry timestamps on existing rows.
- **No secrets stored:** Firebase ID tokens, API keys, and raw uncompressed photos are never written to IndexedDB.

---

## 4. Account Isolation, Privacy & Image Handling

- **Scope isolation (`owner_scope`):**
  - Guest mode uses `owner_scope = "guest"`.
  - Authenticated users use `owner_scope = "user:<firebase_uid>"`.
  - One user's local records cannot be read by another user or mixed into Guest mode.
- **Logout cleanup:** `useAuthStore.logout()` clears cached `diagnoses` and `pendingDiagnoses` for the departing `user:<uid>` scope while preserving local `guest` records separately.
- **Guest vs Authenticated History:**
  - **Guest:** Stored strictly in browser IndexedDB (`sync_status: "local_only"`). Never uploaded silently when signing in later; clearing browser storage removes guest data.
  - **Authenticated:** Syncs with `GET /api/v1/diagnoses`, `POST /api/v1/diagnoses` (idempotent via `client_request_id`), and `DELETE /api/v1/diagnoses/{diagnosis_id}`.
- **Image Privacy:** Only browser-compressed (`<= 1024px`, ~0.8 quality, EXIF/GPS stripped via `browser-image-compression`) blobs are stored for queued requests, and those blobs are cleared immediately (`clearImages: true`) once a queued diagnosis succeeds or is removed by the user.
- **Shared device limitation:** While authenticated IndexedDB rows are scoped and cleared on explicit Sign Out, if an authenticated user leaves the browser signed in without signing out on a shared phone, another person using that browser profile has access to the active session.

---

## 5. Offline Queue, Synchronization & Conflict Rules

- **Queue statuses:** `pending` → `processing` → `completed` / `failed` (bounded to `MAX_PENDING_RETRIES = 3` with exponential backoff) / `requires_attention` (permanent 4xx validation error or retry exhaustion).
- **Idempotency:** Each queued request carries `local_id` sent as `client_request_id` on `POST /api/v1/diagnoses` (backed by unique constraint `uq_diagnoses_user_client_req` on `(user_id, client_request_id)`). Retries return the existing diagnosis record without double-calling Gemini Vision.
- **Sync Coordinator (`web/src/services/sync/syncManager.ts`):** Enforces a single in-flight sync mutex, runs on `online` events and manual **Sync Now** button, handles `401` session expiration gracefully without dropping queued items, and reconciles server vs. local records (`server_id` authoritative).

---

## 6. Export & Deletion (`/history`)

- **Export:** Users can download sanitized JSON or CSV exports of their diagnosis history (never including Firebase UIDs, tokens, or API keys).
- **Deletion:** Requires explicit confirmation (`Confirm Delete`). For synced authenticated diagnoses, `DELETE /api/v1/diagnoses/{diagnosis_id}` must succeed on the backend before removing the local IndexedDB copy (if offline, deletion of synced records is blocked with an explanation rather than falsely claiming server deletion).
