"""Product and ProductLabel ORM models for marketplace catalogue and verified labels."""

from datetime import datetime
from typing import TYPE_CHECKING

from sqlalchemy import (
    JSON,
    Boolean,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    String,
    Text,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from _app.database.base import Base, TimestampMixin, UUIDPrimaryKeyMixin

if TYPE_CHECKING:
    from _app.models.listing import Listing


class Product(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Agricultural input product in the KisanSathi marketplace."""

    __tablename__ = "products"
    __table_args__ = (
        CheckConstraint(
            "product_type IN ('organic', 'chemical', 'fertilizer', 'biocontrol')",
            name="ck_products_type",
        ),
        CheckConstraint(
            "category IN ('fungicides', 'insecticides', 'herbicides', 'bio_pesticides', "
            "'organic_inputs', 'fertilizers', 'micronutrients', 'plant_growth_products', "
            "'other_agricultural_inputs')",
            name="ck_products_category",
        ),
        CheckConstraint(
            "usage_type IN ('organic', 'bio_based', 'chemical', 'nutrient', 'growth_regulator', 'other')",
            name="ck_products_usage_type",
        ),
        CheckConstraint(
            "approval_status IN ('pending', 'approved', 'rejected', 'suspended')",
            name="ck_products_approval_status",
        ),
        Index("ix_products_category_status", "category", "approval_status"),
    )

    name: Mapped[str] = mapped_column(String(160), nullable=False, index=True)
    brand: Mapped[str | None] = mapped_column(String(120), nullable=True, index=True)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    product_type: Mapped[str] = mapped_column(String(32), nullable=False, index=True)
    category: Mapped[str] = mapped_column(
        String(48),
        nullable=False,
        default="other_agricultural_inputs",
        index=True,
    )
    usage_type: Mapped[str] = mapped_column(
        String(32),
        nullable=False,
        default="other",
    )
    active_ingredient: Mapped[str | None] = mapped_column(String(160), nullable=True)
    active_ingredients: Mapped[list[str]] = mapped_column(
        JSON, nullable=False, default=list
    )
    formulation: Mapped[str | None] = mapped_column(String(120), nullable=True)
    target_conditions: Mapped[list[str]] = mapped_column(JSON, nullable=False, default=list)
    compatible_crops: Mapped[list[str]] = mapped_column(JSON, nullable=False, default=list)
    label_dosage: Mapped[str] = mapped_column(Text, nullable=False, default="")
    safety_notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    ppe: Mapped[str | None] = mapped_column(Text, nullable=True)
    pre_harvest_interval: Mapped[str | None] = mapped_column(String(80), nullable=True)
    toxicity_band: Mapped[str | None] = mapped_column(String(40), nullable=True)
    registration_number: Mapped[str | None] = mapped_column(String(80), nullable=True)
    registration_reference: Mapped[str | None] = mapped_column(String(120), nullable=True)
    image_url: Mapped[str | None] = mapped_column(String(500), nullable=True)
    label_document_url: Mapped[str | None] = mapped_column(String(500), nullable=True)
    label_verified: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    approval_status: Mapped[str] = mapped_column(
        String(32),
        nullable=False,
        default="pending",
        index=True,
    )
    is_demo: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)

    listings: Mapped[list["Listing"]] = relationship(
        back_populates="product",
        lazy="select",
    )
    labels: Mapped[list["ProductLabel"]] = relationship(
        back_populates="product",
        cascade="all, delete-orphan",
        lazy="select",
    )


class ProductLabel(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Structured verified official label data for chemical and pesticide products."""

    __tablename__ = "product_labels"
    __table_args__ = (
        CheckConstraint(
            "verification_status IN ('pending_review', 'verified', 'rejected')",
            name="ck_product_labels_verification_status",
        ),
        Index(
            "ix_product_labels_product_status",
            "product_id",
            "verification_status",
        ),
    )

    product_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey("products.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    approved_crops: Mapped[list[str]] = mapped_column(JSON, nullable=False, default=list)
    target_pests_or_diseases: Mapped[list[str]] = mapped_column(
        JSON, nullable=False, default=list
    )
    active_ingredient: Mapped[str] = mapped_column(String(160), nullable=False)
    formulation: Mapped[str | None] = mapped_column(String(120), nullable=True)
    approved_dosage: Mapped[str] = mapped_column(Text, nullable=False)
    application_method: Mapped[str] = mapped_column(Text, nullable=False)
    water_volume_or_basis: Mapped[str | None] = mapped_column(String(160), nullable=True)
    pre_harvest_interval: Mapped[str | None] = mapped_column(String(80), nullable=True)
    re_entry_period: Mapped[str | None] = mapped_column(String(80), nullable=True)
    ppe_requirements: Mapped[str | None] = mapped_column(Text, nullable=True)
    safety_precautions: Mapped[list[str]] = mapped_column(JSON, nullable=False, default=list)
    toxicity_information: Mapped[str | None] = mapped_column(String(120), nullable=True)
    antidote_information: Mapped[str | None] = mapped_column(Text, nullable=True)
    label_source: Mapped[str] = mapped_column(String(200), nullable=False)
    label_document_reference: Mapped[str | None] = mapped_column(String(500), nullable=True)
    verification_status: Mapped[str] = mapped_column(
        String(32),
        nullable=False,
        default="pending_review",
        index=True,
    )
    verified_by: Mapped[str | None] = mapped_column(
        String(36),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    verified_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )

    product: Mapped["Product"] = relationship(back_populates="labels", lazy="select")
