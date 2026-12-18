"""Firebase Admin SDK initialization and ID token verification."""

from typing import Any

import firebase_admin
from firebase_admin import auth as firebase_auth
from firebase_admin import credentials

from _app.core.config import Settings
from _app.core.exceptions import AppError


def get_firebase_app(settings: Settings) -> firebase_admin.App:
    """Return initialized Firebase Admin App, initializing lazily if needed."""
    try:
        return firebase_admin.get_app()
    except ValueError:
        pass

    if not settings.is_firebase_configured:
        raise AppError(
            code="AUTH_NOT_CONFIGURED",
            message="Firebase Admin SDK is not configured on the server.",
            status_code=503,
        )

    try:
        if (
            settings.firebase_project_id.strip()
            and settings.firebase_client_email.strip()
            and settings.firebase_private_key_normalized
        ):
            cred = credentials.Certificate(
                {
                    "type": "service_account",
                    "project_id": settings.firebase_project_id.strip(),
                    "client_email": settings.firebase_client_email.strip(),
                    "private_key": settings.firebase_private_key_normalized,
                    "token_uri": "https://oauth2.googleapis.com/token",
                }
            )
        else:
            cred = credentials.Certificate(settings.google_application_credentials.strip())
    except ValueError as exc:
        raise AppError(
            code="AUTH_NOT_CONFIGURED",
            message=(
                "Firebase Admin service-account credentials are invalid or malformed. "
                "Verify FIREBASE_PRIVATE_KEY uses the PEM private_key value."
            ),
            status_code=503,
        ) from exc

    return firebase_admin.initialize_app(cred)


def verify_firebase_token(id_token: str, settings: Settings) -> dict[str, Any]:
    """Verify a Firebase ID token and return decoded claims or raise AppError."""
    app = get_firebase_app(settings)

    try:
        decoded: dict[str, Any] = firebase_auth.verify_id_token(id_token, app=app)
        return decoded
    except firebase_auth.ExpiredIdTokenError as exc:
        raise AppError(
            code="TOKEN_EXPIRED",
            message="Authentication token has expired. Please sign in again.",
            status_code=401,
        ) from exc
    except firebase_auth.RevokedIdTokenError as exc:
        raise AppError(
            code="TOKEN_REVOKED",
            message="Authentication token has been revoked. Please sign in again.",
            status_code=401,
        ) from exc
    except (
        firebase_auth.InvalidIdTokenError,
        firebase_auth.CertificateFetchError,
        ValueError,
    ) as exc:
        raise AppError(
            code="INVALID_TOKEN",
            message="Invalid authentication token.",
            status_code=401,
        ) from exc
