"""Diagnosis database repository."""

from datetime import datetime
from typing import Any

from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from _app.models.diagnosis import Diagnosis


class DiagnosisRepository:
    """Persists, queries, and deletes Diagnosis rows strictly scoped to owning user."""

    def __init__(self, db: Session) -> None:
        self.db = db

    def get_by_id_for_user(
        self, *, diagnosis_id: str, user_id: str
    ) -> Diagnosis | None:
        """Fetch a diagnosis strictly scoped to the owning user_id."""
        return self.db.scalar(
            select(Diagnosis).where(
                Diagnosis.id == diagnosis_id,
                Diagnosis.user_id == user_id,
            )
        )

    def get_by_client_request_id(
        self, *, user_id: str, client_request_id: str
    ) -> Diagnosis | None:
        """Fetch an existing diagnosis for idempotent offline queue synchronization."""
        return self.db.scalar(
            select(Diagnosis).where(
                Diagnosis.user_id == user_id,
                Diagnosis.client_request_id == client_request_id,
            )
        )

    def list_for_user(
        self,
        *,
        user_id: str,
        crop: str | None = None,
        search: str | None = None,
        date_from: datetime | None = None,
        date_to: datetime | None = None,
        limit: int = 50,
        offset: int = 0,
    ) -> tuple[list[Diagnosis], int]:
        """List authenticated user's diagnoses sorted newest first with optional filters."""
        conditions = [Diagnosis.user_id == user_id]

        if crop and crop.strip():
            crop_term = f"%{crop.strip()}%"
            conditions.append(Diagnosis.crop.ilike(crop_term))

        if search and search.strip():
            search_term = f"%{search.strip()}%"
            conditions.append(
                or_(
                    Diagnosis.crop.ilike(search_term),
                    Diagnosis.condition_name.ilike(search_term),
                    Diagnosis.category.ilike(search_term),
                )
            )

        if date_from is not None:
            conditions.append(Diagnosis.created_at >= date_from)
        if date_to is not None:
            conditions.append(Diagnosis.created_at <= date_to)

        total_stmt = select(func.count()).select_from(Diagnosis).where(*conditions)
        total = int(self.db.scalar(total_stmt) or 0)

        items_stmt = (
            select(Diagnosis)
            .where(*conditions)
            .order_by(Diagnosis.created_at.desc())
            .offset(offset)
            .limit(limit)
        )
        items = list(self.db.scalars(items_stmt).all())
        return items, total

    def create(
        self,
        *,
        user_id: str,
        crop: str,
        category: str,
        condition_name: str,
        confidence: float,
        severity: str,
        result_json: dict[str, Any],
        language: str,
        needs_expert: bool,
        client_request_id: str | None = None,
    ) -> Diagnosis:
        """Create and commit a Diagnosis record without storing raw uploaded images."""
        record = Diagnosis(
            user_id=user_id,
            client_request_id=client_request_id,
            crop=crop,
            category=category,
            condition_name=condition_name,
            confidence=confidence,
            severity=severity,
            result_json=result_json,
            thumbnail_b64=None,
            language=language,
            needs_expert=needs_expert,
        )
        self.db.add(record)
        self.db.commit()
        self.db.refresh(record)
        return record

    def delete_for_user(self, *, diagnosis_id: str, user_id: str) -> Diagnosis | None:
        """Delete an owned diagnosis record and return the deleted row metadata, if found."""
        record = self.get_by_id_for_user(diagnosis_id=diagnosis_id, user_id=user_id)
        if record is None:
            return None
        self.db.delete(record)
        self.db.commit()
        return record
