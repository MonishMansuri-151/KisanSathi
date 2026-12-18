"""AuditLog database repository."""

from typing import Any

from sqlalchemy.orm import Session

from _app.models.audit_log import AuditLog


class AuditLogRepository:
    """Persists security and lifecycle audit events."""

    def __init__(self, db: Session) -> None:
        self.db = db

    def create(
        self,
        *,
        actor_user_id: str | None,
        action: str,
        resource_type: str,
        resource_id: str | None = None,
        metadata_json: dict[str, Any] | None = None,
    ) -> AuditLog:
        """Insert and commit a single audit log entry."""
        entry = AuditLog(
            actor_user_id=actor_user_id,
            action=action,
            resource_type=resource_type,
            resource_id=resource_id,
            metadata_json=metadata_json or {},
        )
        self.db.add(entry)
        self.db.commit()
        self.db.refresh(entry)
        return entry
