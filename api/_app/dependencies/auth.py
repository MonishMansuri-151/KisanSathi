"""Reusable FastAPI authentication and role-based authorization dependencies."""

from collections.abc import Callable

from fastapi import Depends, Request
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from _app.core.config import Settings, get_settings
from _app.core.exceptions import AppError
from _app.core.firebase_admin import verify_firebase_token
from _app.core.security import UserRole
from _app.dependencies.database import get_db
from _app.models.user import User
from _app.schemas.auth import VerifiedUserResponse
from _app.services.user_service import UserService

bearer_scheme = HTTPBearer(auto_error=False)


def get_verified_firebase_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    settings: Settings = Depends(get_settings),
) -> VerifiedUserResponse:
    """Validate Authorization Bearer Firebase ID token and return verified identity."""
    if (
        credentials is None
        or credentials.scheme.lower() != "bearer"
        or not credentials.credentials.strip()
    ):
        raise AppError(
            code="UNAUTHORIZED",
            message="Missing or invalid Authorization Bearer token.",
            status_code=401,
        )

    decoded = verify_firebase_token(credentials.credentials.strip(), settings)
    uid = decoded.get("uid") or decoded.get("sub")
    if not isinstance(uid, str) or not uid:
        raise AppError(
            code="INVALID_TOKEN",
            message="Token does not contain a valid user identifier.",
            status_code=401,
        )

    firebase_claim = decoded.get("firebase")
    sign_in_provider = (
        firebase_claim.get("sign_in_provider")
        if isinstance(firebase_claim, dict)
        else None
    )

    return VerifiedUserResponse(
        uid=uid,
        email=decoded.get("email"),
        email_verified=bool(decoded.get("email_verified", False)),
        phone_number=decoded.get("phone_number"),
        name=decoded.get("name"),
        picture=decoded.get("picture"),
        sign_in_provider=sign_in_provider,
    )


# Backwards-compatible alias for Phase 2 callers/tests.
get_current_user = get_verified_firebase_user


def get_current_db_user(
    verified: VerifiedUserResponse = Depends(get_verified_firebase_user),
    db: Session = Depends(get_db),
) -> User:
    """Resolve and sync the authenticated Firebase user to a persisted User row."""
    service = UserService(db)
    user, _created = service.sync_verified_user(verified)
    return user


def get_optional_db_user(
    request: Request,
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    settings: Settings = Depends(get_settings),
    db: Session = Depends(get_db),
) -> User | None:
    """Return synced DB user when Authorization header is provided; None for guest callers."""
    raw_auth_header = request.headers.get("authorization")
    if raw_auth_header is None:
        return None
    verified = get_verified_firebase_user(credentials=credentials, settings=settings)
    user, _created = UserService(db).sync_verified_user(verified)
    return user


def require_roles(*allowed_roles: UserRole) -> Callable[[User], User]:
    """Build a FastAPI dependency enforcing role-based access control."""
    allowed_values = {role.value for role in allowed_roles}

    def _check_role(current_user: User = Depends(get_current_db_user)) -> User:
        if current_user.role not in allowed_values:
            raise AppError(
                code="FORBIDDEN",
                message="You do not have permission to perform this action.",
                status_code=403,
            )
        return current_user

    return _check_role
