"""TreatmentKnowledge and TreatmentRecord ORM models for curated guidance."""

from typing import Any

from sqlalchemy import (
    JSON,
    Boolean,
    CheckConstraint,
    ForeignKey,
    Index,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from _app.database.base import Base, TimestampMixin, UUIDPrimaryKeyMixin


class TreatmentKnowledge(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Curated condition-level knowledge keyed by unique condition identifier."""

    __tablename__ = "treatment_knowledge"

    condition_key: Mapped[str] = mapped_column(
        String(160),
        unique=True,
        index=True,
        nullable=False,
    )
    condition_name: Mapped[str | None] = mapped_column(String(160), nullable=True)
    crops: Mapped[list[str]] = mapped_column(JSON, nullable=False, default=list)
    category: Mapped[str] = mapped_column(String(100), nullable=False)
    organic_json: Mapped[dict[str, Any]] = mapped_column(JSON, nullable=False, default=dict)
    preventive_json: Mapped[dict[str, Any]] = mapped_column(JSON, nullable=False, default=dict)
    chemical_active_ingredients_json: Mapped[list[dict[str, Any]]] = mapped_column(
        JSON, nullable=False, default=list
    )
    translations_json: Mapped[dict[str, Any]] = mapped_column(JSON, nullable=False, default=dict)

    records: Mapped[list["TreatmentRecord"]] = relationship(
        back_populates="knowledge",
        cascade="all, delete-orphan",
        lazy="select",
    )


class TreatmentRecord(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Structured, source-attributed treatment guidance linked to TreatmentKnowledge."""

    __tablename__ = "treatment_records"
    __table_args__ = (
        CheckConstraint(
            "treatment_type IN ('organic', 'biological', 'cultural', 'preventive', 'chemical_guidance')",
            name="ck_treatment_records_type",
        ),
        CheckConstraint(
            "verification_status IN ('verified', 'pending_review', 'rejected')",
            name="ck_treatment_records_verification_status",
        ),
        CheckConstraint(
            "language IN ('en', 'hi', 'raj')",
            name="ck_treatment_records_language",
        ),
        UniqueConstraint(
            "condition_key",
            "treatment_type",
            "language",
            "title",
            name="uq_treatment_records_unique_entry",
        ),
        Index(
            "ix_treatment_records_lookup",
            "condition_key",
            "treatment_type",
            "verification_status",
            "language",
        ),
    )

    knowledge_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey("treatment_knowledge.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    condition_key: Mapped[str] = mapped_column(String(160), nullable=False, index=True)
    condition_name: Mapped[str] = mapped_column(String(160), nullable=False, index=True)
    affected_crops: Mapped[list[str]] = mapped_column(JSON, nullable=False, default=list)
    treatment_type: Mapped[str] = mapped_column(String(32), nullable=False, index=True)
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False)
    instructions: Mapped[list[str]] = mapped_column(JSON, nullable=False, default=list)
    precautions: Mapped[list[str]] = mapped_column(JSON, nullable=False, default=list)
    applicable_growth_stages: Mapped[list[str]] = mapped_column(
        JSON, nullable=False, default=list
    )
    source_name: Mapped[str] = mapped_column(String(200), nullable=False)
    source_url: Mapped[str | None] = mapped_column(String(500), nullable=True)
    source_type: Mapped[str] = mapped_column(String(64), nullable=False)
    language: Mapped[str] = mapped_column(String(10), nullable=False, default="en")
    verification_status: Mapped[str] = mapped_column(
        String(32), nullable=False, default="pending_review", index=True
    )
    is_demo: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)

    knowledge: Mapped["TreatmentKnowledge"] = relationship(
        back_populates="records",
        lazy="select",
    )
