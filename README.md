# KisanSathi

**AI Crop Doctor & Smart Agri Marketplace** (built incrementally phase by phase).

## Implementation Status (Project TODO)

- [x] **Phase 0:** Project Foundation (`web/`, `api/`, `shared/`, `docs/`, `vercel.json`)
- [x] **Phase 1:** UI Design System & Routing (`react-router-dom`, reusable UI components)
- [x] **Phase 2:** Firebase Authentication System (Google Sign-In, Phone OTP, Guest Mode, Zustand store, `GET /api/v1/me`)
- [x] **Phase 3:** Database & Backend Foundation (SQLAlchemy 2.0, SQLite local / Turso libSQL production, Alembic migrations, user sync & profile APIs)
- [x] **Phase 4:** AI Crop Doctor + Gemini Vision Integration (`POST /api/v1/diagnoses`, `google-genai`, client image compression)
- [x] **Phase 5:** AI Diagnosis Result Screen & Report (`/diagnosis/:diagnosisId`, `GET /api/v1/diagnoses/{diagnosis_id}`, `react-i18next` en/hi/raj, print layout)
- [x] **Phase 6:** Smart Treatment Recommendation Engine (`treatment_records`, deterministic matching, `GET /api/v1/treatments/recommendations/{diagnosis_id}`, chemical safety framework)
- [x] **Phase 7:** Smart Agri Medicine Marketplace (`/marketplace`, `/marketplace/products/:productId`, `/marketplace/compare`, `ProductLabel` verification, Admin verification endpoints)
- [x] **Phase 8:** Multilingual Support & Voice Assistant (`en`/`hi`/`raj` `translation.json`, `LanguageSelector`, `POST /api/v1/stt` Groq/OpenAI Whisper, `VoiceInput`, `TextToSpeech`)
- [x] **Phase 9:** Weather Intelligence, Smart Spray Window & Crop Disease Risk Radar (`/weather`, Open-Meteo `GET /api/v1/weather/{districts,current,forecast}`, `spray_window_service`, `disease_risk_service`)
- [x] **Phase 10:** Offline PWA, Diagnosis History, IndexedDB & Synchronization (`/history`, `vite-plugin-pwa`, Dexie.js, pending queue, sync manager, JSON/CSV export & deletion)
- [x] **Phase 11:** Testing and Deployment Readiness (Integration Audit, Rate Limiting, Playwright E2E, Vercel Configuration, [docs/FINAL_TEST_REPORT.md](docs/FINAL_TEST_REPORT.md))

## Repository Structure

```text
kisansathi/
├── api/
│   ├── index.py          # Single Vercel ASGI entrypoint
│   ├── _app/             # Modular FastAPI layers (core, database, models, schemas, repositories, services, routers, dependencies)
│   ├── _migrations/      # Alembic migrations
│   └── _tests/           # Pytest backend test suite
├── web/                  # React 18 + Vite + TypeScript + Tailwind CSS frontend
├── shared/               # Shared API contracts across frontend and backend
├── docs/                 # Architecture, design system, auth, database, and crop-doctor docs
├── alembic.ini
├── .env.example
├── requirements.txt
├── package.json
└── vercel.json
```

## Local Setup

1. Copy `.env.example` to `.env`:
   ```powershell
   Copy-Item .env.example .env
   ```

2. Create a Python virtual environment and install backend dependencies:
   ```powershell
   python -m venv .venv
   .\.venv\Scripts\Activate.ps1
   pip install -r requirements.txt
   ```

3. Install frontend dependencies:
   ```powershell
   npm run setup:web
   ```

## Gemini Vision Setup (Phase 4)

1. Generate an API key in [Google AI Studio](https://aistudio.google.com/apikey).
2. Add backend-only variables to `.env` (never prefix with `VITE_`):
   ```ini
   GEMINI_API_KEY=your_api_key_here
   GEMINI_MODEL=gemini-2.5-flash
   GEMINI_TIMEOUT_SECONDS=30
   MAX_DIAGNOSIS_IMAGE_BYTES=4194304
   ```
3. Restart FastAPI after editing `.env`.

### Diagnosis APIs (`POST /api/v1/diagnoses`, `GET /api/v1/diagnoses/{diagnosis_id}`)

- `POST /api/v1/diagnoses`: Accepts `multipart/form-data` with `images` (1–3 JPEG/PNG/WebP files validated by magic bytes), `crop_name` (required), `growth_stage` (optional), `language` (`en` | `hi` | `raj`), `symptoms` (optional), and `district` (optional).
  - If `Authorization: Bearer <firebase_id_token>` is sent, verifies the token and persists the `Diagnosis` row (without saving uploaded images).
  - If no `Authorization` header is sent, runs in Guest Mode and returns the diagnosis without cloud persistence.
- `GET /api/v1/diagnoses`: Protected endpoint returning the authenticated user's diagnosis history sorted newest first (with `crop`, `search`, `date_from`, `date_to`, `limit`, `offset`).
- `GET /api/v1/diagnoses/{diagnosis_id}`: Protected endpoint returning a saved diagnosis strictly owned by the authenticated caller (`404` if missing or owned by another user; `401` for unauthenticated/guest callers).
- `DELETE /api/v1/diagnoses/{diagnosis_id}`: Protected endpoint deleting an owned diagnosis record and logging `diagnosis.deleted` audit history.
- Offline Queue & PWA Sync: Supports idempotent `client_request_id` on `POST /api/v1/diagnoses`, Dexie IndexedDB local storage, `vite-plugin-pwa` offline app shell, `/history` management, and JSON/CSV exports. Note that **live AI diagnosis always requires internet**. See [docs/offline-pwa.md](docs/offline-pwa.md), [docs/diagnosis-result.md](docs/diagnosis-result.md), and [docs/crop-doctor.md](docs/crop-doctor.md).

### Treatment Recommendation APIs (Phase 6)

- `GET /api/v1/treatments/recommendations/{diagnosis_id}`: Protected endpoint resolving the caller's owned `Diagnosis` and returning matched database `TreatmentRecord` entries grouped by `organic`, `biological`, `cultural`, `preventive`, and `chemical_guidance` (`[]` in Phase 6 until verified label data connects in Phase 7).
- `POST /api/v1/treatments/recommendations/preview`: Stateless lookup for temporary guest diagnoses without persisting cloud records.
- `GET /api/v1/treatments/conditions`: Lists curated conditions and non-rejected record counts.
- Seed curated `DEMO` / `pending_review` treatment records locally:
  ```powershell
  .\.venv\Scripts\python.exe api\_app\database\seed_treatments.py
  ```
- See [docs/treatments.md](docs/treatments.md) for verification, matching, and chemical safety rules.

### Marketplace & Admin Verification APIs (Phase 7)

- **Public Marketplace:** `GET /api/v1/marketplace/products`, `GET /api/v1/marketplace/products/{product_id}`, `POST /api/v1/marketplace/compare`, `GET /api/v1/marketplace/recommendations/{diagnosis_id}`, `POST /api/v1/marketplace/recommendations/preview`.
- **Admin Verification (`UserRole.ADMIN` required):** `PATCH /api/v1/admin/sellers/{seller_id}/verify`, `PATCH /api/v1/admin/products/{product_id}/review`, `PATCH /api/v1/admin/listings/{listing_id}/review`, `PATCH /api/v1/admin/labels/{label_id}/verify`.
- Seed clearly-labelled `DEMO` marketplace items locally:
  ```powershell
  .\.venv\Scripts\python.exe api\_app\database\seed_marketplace.py
  ```
- See [docs/marketplace.md](docs/marketplace.md) for seller, listing, and product-label verification rules.

### Multilingual & Voice APIs (Phase 8)

- **Languages:** English (`en`), Hindi (`hi`), and Rajasthani in Devanagari (`raj`, provisional pending native-speaker review) via `web/src/locales/{en,hi,raj}/translation.json` and `useLanguageStore` persisted in `localStorage`.
- **Speech-to-Text (`POST /api/v1/stt`):** Accepts `multipart/form-data` (`audio`, optional `language`, optional `duration_seconds`), validates magic bytes in memory, forwards audio to Groq Whisper (`STT_PROVIDER=groq`, default) or OpenAI Whisper (`STT_PROVIDER=openai`), and discards audio buffers immediately after transcription.
- Configure backend-only variables in `.env`:
  ```ini
  STT_PROVIDER=groq
  GROQ_API_KEY=
  GROQ_STT_MODEL=whisper-large-v3-turbo
  OPENAI_API_KEY=
  OPENAI_STT_MODEL=whisper-1
  ```
- **Text-to-Speech:** Client-side Web Speech API (`speechSynthesis`) with explicit Play/Pause/Resume/Stop controls and automatic Hindi fallback disclosure when `raj` is selected.
- See [docs/voice-and-i18n.md](docs/voice-and-i18n.md) for voice security, browser compatibility, and translation review status.

### Weather Intelligence APIs (Phase 9)

- **Endpoints:** `GET /api/v1/weather/districts` (Rajasthan district directory), `GET /api/v1/weather/current`, `GET /api/v1/weather/forecast` (`hours=1..48`, `days=1..7`, optional `district` or `latitude`/`longitude`, optional `crop`, optional `refresh=true`).
- **Provider:** Fetches live forecast metrics from Open-Meteo (`https://api.open-meteo.com/v1/forecast`, no API key required) with a configurable short-lived TTL cache (`WEATHER_CACHE_TTL_SECONDS=600`).
- **Heuristics:** `spray_window_service.py` screens hourly wind/gust/rain/temperature thresholds (`favorable_weather`, `caution`, `unfavorable_weather`, `insufficient_data`); `disease_risk_service.py` computes a general environmental risk indicator (`low`, `moderate`, `high`, `insufficient_data`) without claiming crop disease diagnosis.
- See [docs/weather.md](docs/weather.md) for Open-Meteo parameters, units, district configuration, spray thresholds, and disease risk limitations.

## Database Architecture & Migrations

All persistent data is managed exclusively by the FastAPI backend via SQLAlchemy 2.0:
- **Local Development:** SQLite (`kisansathi.db` via `DATABASE_URL=sqlite:///./kisansathi.db`).
- **Production:** Turso/libSQL (`DATABASE_URL=sqlite+libsql://<db>-<org>.turso.io`, `TURSO_AUTH_TOKEN=<token>`).

See [docs/database.md](docs/database.md) for entity relationships and user sync flow.

```powershell
# Apply migrations
.\.venv\Scripts\python.exe -m alembic upgrade head

# Check current revision
.\.venv\Scripts\python.exe -m alembic current
```

## API Documentation Location

In development mode (`APP_ENV=development`), FastAPI serves interactive API docs at:
- Swagger UI: `http://127.0.0.1:8000/api/docs`
- OpenAPI JSON: `http://127.0.0.1:8000/api/openapi.json`

## Running Locally

Terminal 1 (FastAPI backend on port `8000`):
```powershell
.\.venv\Scripts\python.exe -m uvicorn api.index:app --reload --host 127.0.0.1 --port 8000
```

Terminal 2 (Vite frontend on port `5173`):
```powershell
npm run dev:web
```

## Testing

Backend tests:
```powershell
.\.venv\Scripts\python.exe -m pytest api/_tests -v
```

Frontend unit tests, typecheck, lint, production build, and Playwright end-to-end suite:
```powershell
npm run test:web
npm run typecheck:web
npm run lint:web
npm run build:web
npm --prefix web run test:e2e
```

Wait for FastAPI (`127.0.0.1:8000`) and Vite preview (`127.0.0.1:4173`) to be running when running `npm --prefix web run test:e2e` manually, or use `web/playwright.config.ts` (`baseURL: http://127.0.0.1:4173`).

See [docs/FINAL_TEST_REPORT.md](docs/FINAL_TEST_REPORT.md) for the complete Phase 11 audit, integration verification, real provider test status, security checklist, and responsive verification results.

## Rate Limiting & Vercel Production Deployment Checklist

- **Sliding-Window Rate Limiting:** Backend endpoints `POST /api/v1/diagnoses` (`AI_RATE_LIMIT_PER_MINUTE=20`) and `POST /api/v1/stt` (`STT_RATE_LIMIT_PER_MINUTE=30`) enforce sliding-window rate limiting (`429 RATE_LIMITED`). Pair with Vercel Firewall / WAF or Redis for multi-instance production scaling.
- **Single-Domain Vercel Architecture (`vercel.json`):** Serves static Vite output (`web/dist`), rewrites `/api/(.*)` to `api/index.py`, and falls back remaining SPA routes to `/index.html`. Root `requirements.txt` pins `libsql-experimental==0.0.55; sys_platform != "win32"` for Linux Vercel + Turso compatibility.
- **Production Environment Variables Required on Vercel:**
  - `APP_ENV=production` (automatically hides `/api/docs` and `/api/openapi.json`)
  - `CORS_ORIGINS=https://<your-domain>.vercel.app`
  - `DATABASE_URL=sqlite+libsql://<db>-<org>.turso.io` and `TURSO_AUTH_TOKEN`
  - `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY`
  - `GEMINI_API_KEY`, `GEMINI_MODEL`
  - `STT_PROVIDER=groq`, `GROQ_API_KEY`, `GROQ_STT_MODEL` (or OpenAI equivalent)
  - Public frontend variables: `VITE_APP_NAME=KisanSathi` and `VITE_FIREBASE_*`
- **Database Migration Reminder:** Run Alembic migrations (`alembic upgrade head`) against your Turso/production database before serving production traffic.

## Troubleshooting

- **`503 Configuration Error` on AI Diagnosis, STT, or Auth:** Ensure `.env` exists at repo root with non-empty `GEMINI_API_KEY`, `GROQ_API_KEY` (or `OPENAI_API_KEY`), and Firebase Admin credentials (`FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY`).
- **Missing Demo Treatments or Marketplace Products Locally:** Run `.\.venv\Scripts\python.exe api\_app\database\seed_treatments.py` and `.\.venv\Scripts\python.exe api\_app\database\seed_marketplace.py` after `alembic upgrade head`.
- **Guest Offline History Missing:** Guest history is stored exclusively in browser IndexedDB (`Dexie`). Clearing site data deletes local guest records.

## Known Limitations

- **Live Provider Verification in Clean Local Env:** Without `.env` credentials, Firebase Auth, Gemini Vision, Groq/OpenAI Whisper STT, and Turso/libSQL live calls remain unconfigured (`SKIPPED` in local runs) until production secrets are provided.
- **Rajasthani (`raj`) Translations & Voice Output:** Devanagari translations in `web/src/locales/raj/translation.json` are provisional pending native-speaker review; browser `speechSynthesis` falls back to Hindi (`hi-IN`) voices when no native Rajasthani voice is installed.
- **Single-Instance In-Memory Rate Limiting:** Built-in sliding-window rate limits track state per worker instance; use Vercel Firewall / Redis in multi-instance production.
