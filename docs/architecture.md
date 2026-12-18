# KisanSathi – Phase 0 Architecture

## Single-Domain Architecture

KisanSathi deploys the React SPA (`web/`) and FastAPI backend (`api/`) inside one Vercel project under the same domain.

### Local Development Flow

1. FastAPI runs on `http://127.0.0.1:8000` serving `/api/*`.
2. Vite runs on `http://127.0.0.1:5173`.
3. React components call `healthService.getHealth()`, which uses `apiClient.get('/health')` to request the relative URL `/api/health`.
4. Vite's dev proxy (`web/vite.config.ts`) intercepts `/api/*` requests and forwards them to `http://127.0.0.1:8000`.

### Production Flow (Vercel)

1. `vercel.json` builds `web/` into `web/dist`.
2. Requests matching `/api/(.*)` rewrite to `/api/index.py` (FastAPI ASGI app).
3. All non-API requests rewrite to `/index.html` for React Router SPA fallback.
4. Internal FastAPI modules live under `api/_app/` so Vercel does not expose internal modules as separate serverless endpoints.
