# KisanSathi – Phase 5: AI Diagnosis Result Screen & Report

## Route & Data Flow

- Route: `/diagnosis/:diagnosisId` (`DiagnosisResultPage`) inside `ProtectedRoute`.
- **Authenticated users:**
  - Immediately displays the response cached in `useDiagnosisStore` right after `POST /api/v1/diagnoses` (no redundant API calls).
  - On direct URL navigation or refresh, fetches `GET /api/v1/diagnoses/{diagnosis_id}` with `Authorization: Bearer <firebase_id_token>`. Ownership is enforced strictly in the backend repository (`user_id == current_user.id`).
- **Guest users:**
  - Redirected to `/diagnosis/guest` using in-memory `useDiagnosisStore` state (never written to URL query parameters or cloud DB).
  - If refreshed directly at `/diagnosis/guest`, renders a clear "Temporary Guest Result Unavailable" state with a **New Diagnosis** button.

## Confidence Interpretation & Safety

- **High:** `>= 80%`
- **Medium:** `55%–79%`
- **Low:** `< 55%` (triggers visible low-confidence warning and expert referral warning)
- **Unclear / High Severity / `needs_expert_referral`:** Always displays a calm expert referral warning regardless of other scores.
- **Treatment Section:** Dynamically loads database-backed organic, biological, cultural, preventive, and verified chemical safety guidance via `GET /api/v1/treatments/recommendations/{diagnosis_id}` (or `POST /api/v1/treatments/recommendations/preview` for guest diagnoses) and connects eligible products from `/api/v1/marketplace/recommendations/*`.

## Internationalization

- Uses `react-i18next` (`en`, `hi`, `raj`) backed by `web/src/locales/{en,hi,raj}/translation.json`.
- **Note:** Rajasthani (`raj`) Devanagari UI strings in `web/src/locales/raj/translation.json` are **provisional** pending review by a native Rajasthani agricultural speaker.
