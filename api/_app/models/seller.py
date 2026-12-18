"""Seller ORM model linked one-to-one with a User account."""

from datetime import datetime
from typing import TYPE_CHECKING

from sqlalchemy import Boolean, CheckConstraint, DateTime, ForeignKey, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from _app.database.base import Base, UUIDPrimaryKeyMixin, utc_now

if TYPE_CHECKING:
    from _app.models.listing import Listing
    from _app.models.review import Review
    from _app.models.user import User


class Seller(UUIDPrimaryKeyMixin, Base):
    """Agri seller profile managed via administrative verification."""

    __tablename__ = "sellers"
    __table_args__ = (
        CheckConstraint(
            "verification_status IN ('pending', 'verified', 'rejected', 'suspended')",
            name="ck_sellers_verification_status",
        ),
    )

    user_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey("users.id", ondelete="CASCADE"),
        unique=True,
        index=True,
        nullable=False,
    )
    business_name: Mapped[str] = mapped_column(String(160), nullable=False)
    region: Mapped[str] = mapped_column(String(120), nullable=False, index=True)
    contact: Mapped[str] = mapped_column(String(120), nullable=False)
    business_address: Mapped[str | None] = mapped_column(Text, nullable=True)
    seller_license_reference: Mapped[str | None] = mapped_column(String(120), nullable=True)
    verification_status: Mapped[str] = mapped_column(
        String(32), nullable=False, default="pending", index=True
    )
    verification_source: Mapped[str | None] = mapped_column(String(200), nullable=True)
    verification_notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    verified_by: Mapped[str | None] = mapped_column(
        String(36),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    verified_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    is_demo: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=utc_now,
        nullable=False,
    )

    user: Mapped["User"] = relationship(
        back_populates="seller_profile",
        foreign_keys=[user_id],
        lazy="select",
    )
    listings: Mapped[list["Listing"]] = relationship(
        back_populates="seller", lazy="select"
    )
    reviews: Mapped[list["Review"]] = relationship(
        back_populates="seller", lazy="select"
    )
