# KisanSathi – Phase 4: AI Crop Doctor + Gemini Vision

## Diagnosis Flow

1. Farmer opens `/crop-doctor` and selects or captures 1–3 crop photos (`JPEG`, `PNG`, or `WebP`).
2. `web/src/services/imageCompression.ts` compresses photos client-side via `browser-image-compression` (`maxWidthOrHeight: 1024`, `initialQuality: 0.8`, target `< 400 KB`, `preserveExif: false`).
3. `diagnosisApiService.submitDiagnosis` sends `multipart/form-data` to `POST /api/v1/diagnoses` (attaching `Authorization: Bearer <id_token>` when signed in, or omitting it in Guest Mode).
4. `api/_app/services/image_validator.py` verifies upload count (`1..3`), byte size cap, and binary magic bytes (ignoring untrusted filenames/Content-Type).
5. `api/_app/services/gemini_service.py` calls Google Gemini Vision (`google-genai`) via `asyncio.to_thread` + `asyncio.wait_for`, reading `GEMINI_API_KEY` and `GEMINI_MODEL` from backend environment variables.
6. `GeminiDiagnosisPayload` validates categories, severity, spread risk, confidence (`0.0–1.0`), and enforces conservative `needs_expert_referral` rules.
7. Authenticated callers persist a `Diagnosis` row (without storing original images) and an `AuditLog` entry; guests receive the result without cloud persistence.

## Production Hardening Note (Rate Limiting)

In-memory sliding-window rate limiting (`api/_app/dependencies/rate_limit.py`) is bundled on `POST /api/v1/diagnoses` (`AI_RATE_LIMIT_PER_MINUTE`, default `20` req/min) and `POST /api/v1/stt` (`STT_RATE_LIMIT_PER_MINUTE`, default `30` req/min), returning HTTP `429 RATE_LIMITED`. For multi-instance serverless scaling on Vercel, pair this guard with Vercel Firewall / WAF or distributed Redis rate limiting.
