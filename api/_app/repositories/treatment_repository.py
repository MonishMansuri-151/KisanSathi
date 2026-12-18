"""Database repository for treatment knowledge and structured treatment records."""

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from _app.models.treatment_knowledge import TreatmentKnowledge, TreatmentRecord


class TreatmentRepository:
    """Queries TreatmentKnowledge and non-rejected TreatmentRecord rows."""

    def __init__(self, db: Session) -> None:
        self.db = db

    def list_non_rejected_records(self) -> list[TreatmentRecord]:
        """Return all treatment records whose verification_status is not rejected."""
        stmt = (
            select(TreatmentRecord)
            .where(TreatmentRecord.verification_status != "rejected")
            .order_by(TreatmentRecord.condition_key.asc(), TreatmentRecord.treatment_type.asc())
        )
        return list(self.db.scalars(stmt).all())

    def list_conditions_with_counts(self) -> list[tuple[TreatmentKnowledge, int]]:
        """Return curated conditions and count of non-rejected treatment records."""
        count_subq = (
            select(
                TreatmentRecord.knowledge_id,
                func.count(TreatmentRecord.id).label("rec_count"),
            )
            .where(TreatmentRecord.verification_status != "rejected")
            .group_by(TreatmentRecord.knowledge_id)
            .subquery()
        )
        stmt = (
            select(
                TreatmentKnowledge,
                func.coalesce(count_subq.c.rec_count, 0),
            )
            .outerjoin(count_subq, TreatmentKnowledge.id == count_subq.c.knowledge_id)
            .order_by(TreatmentKnowledge.condition_key.asc())
        )
        return [(row[0], int(row[1])) for row in self.db.execute(stmt).all()]
