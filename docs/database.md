# KisanSathi – Phase 3: Database & Backend Architecture

## Layered Backend Structure (`api/_app/`)

Internal backend modules live inside `api/_app/` so Vercel treats `api/index.py` as the single serverless function entrypoint while keeping clean modular separation:

- `core/`: Settings (`config.py`), security/roles (`security.py`), exception handlers (`exceptions.py`), Firebase Admin (`firebase_admin.py`).
- `database/`: Declarative `Base`, UUID/timestamp mixins (`base.py`), singleton SQLAlchemy engine & `get_db()` session lifecycle (`session.py`).
- `models/`: `User`, `Diagnosis`, `TreatmentKnowledge`, `TreatmentRecord`, `Product`, `ProductLabel`, `Seller`, `Listing`, `Review`, `AuditLog`.
- `schemas/`: Pydantic v2 request/response validation schemas.
- `repositories/`: SQLAlchemy query encapsulation (`UserRepository`, `AuditLogRepository`).
- `services/`: Business logic (`UserService`).
- `dependencies/`: FastAPI `get_db`, `get_verified_firebase_user`, `get_current_db_user`, and `require_roles`.
- `routers/`: Thin HTTP endpoints (`health.py`, `auth.py`, `users.py`).

## Entity Relationships

- `User` (1) → (N) `Diagnosis` (`user_id` nullable FK with `SET NULL` for guest/local distinction)
- `User` (1) → (0..1) `Seller` (`user_id` unique FK with `CASCADE`)
- `User` (1) → (N) `Review`
- `User` (1) → (N) `AuditLog` (`actor_user_id` nullable FK with `SET NULL`)
- `TreatmentKnowledge` (1) → (N) `TreatmentRecord` (`knowledge_id` FK with `CASCADE`)
- `Product` (1) → (N) `Listing`
- `Product` (1) → (N) `ProductLabel` (`product_id` FK with `CASCADE`)
- `Seller` (1) → (N) `Listing`
- `Seller` (1) → (N) `Review`

## User Synchronization & Profile Endpoints

- `GET /api/v1/me`: Verifies Firebase Bearer token, syncs/fetches DB `User`, returns verified identity + `user`.
- `POST /api/v1/users/sync`: Verifies Firebase Bearer token, creates default `farmer` record if missing (race-safe on `firebase_uid` uniqueness), returns `{ created, user }`.
- `GET /api/v1/users/me`: Returns persisted `UserProfileResponse`.
- `PATCH /api/v1/users/me`: Allows updating `display_name`, `language` (`en | hi | raj`), and `phone` (only if verified on the caller's Firebase token). Rejects `role`, `firebase_uid`, and `is_active`.
