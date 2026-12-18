"""Business logic for Firebase-to-database user synchronization and profile management."""

import logging

from sqlalchemy.orm import Session

from _app.core.exceptions import AppError
from _app.core.security import redact_identifier
from _app.models.user import User
from _app.repositories.audit_log_repository import AuditLogRepository
from _app.repositories.user_repository import UserRepository
from _app.schemas.auth import VerifiedUserResponse
from _app.schemas.user import UserProfileUpdateRequest

logger = logging.getLogger("kisansathi.users")


class UserService:
    """Coordinates user synchronization, profile reads, and safe updates."""

    def __init__(self, db: Session) -> None:
        self.db = db
        self.users = UserRepository(db)
        self.audit_logs = AuditLogRepository(db)

    def sync_verified_user(
        self, verified: VerifiedUserResponse
    ) -> tuple[User, bool]:
        """Ensure an authenticated Firebase user has a persisted farmer account."""
        user, created = self.users.get_or_create_farmer(
            firebase_uid=verified.uid,
            email=verified.email if verified.email_verified or verified.email else None,
            phone=verified.phone_number,
            display_name=verified.name,
        )

        if not user.is_active:
            raise AppError(
                code="ACCOUNT_DISABLED",
                message="This account has been deactivated.",
                status_code=403,
            )

        if created:
            logger.info(
                "Created new farmer user id=%s provider=%s email=%s",
                user.id,
                verified.sign_in_provider or "unknown",
                redact_identifier(user.email),
            )
            self.audit_logs.create(
                actor_user_id=user.id,
                action="user.registered",
                resource_type="user",
                resource_id=user.id,
                metadata_json={
                    "provider": verified.sign_in_provider or "unknown",
                    "role": user.role,
                },
            )

        return user, created

    def update_own_profile(
        self,
        user: User,
        verified: VerifiedUserResponse,
        payload: UserProfileUpdateRequest,
    ) -> User:
        """Update allowed self-service profile fields with strict verification checks."""
        fields_set = payload.model_fields_set
        if not fields_set:
            return user

        update_phone = "phone" in fields_set
        if update_phone:
            if not verified.phone_number or payload.phone != verified.phone_number:
                raise AppError(
                    code="PHONE_NOT_VERIFIED",
                    message=(
                        "Phone number can only be updated to a phone number verified "
                        "on your current Firebase authentication token."
                    ),
                    status_code=403,
                )

        updated = self.users.update_profile(
            user,
            display_name=payload.display_name,
            language=payload.language,
            phone=payload.phone,
            update_display_name="display_name" in fields_set,
            update_language="language" in fields_set,
            update_phone=update_phone,
        )

        self.audit_logs.create(
            actor_user_id=user.id,
            action="user.profile_updated",
            resource_type="user",
            resource_id=user.id,
            metadata_json={"updated_fields": sorted(fields_set)},
        )

        return updated
