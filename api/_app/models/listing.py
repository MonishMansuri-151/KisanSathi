"""Listing ORM model connecting Products and Sellers."""

from datetime import datetime
from decimal import Decimal
from typing import TYPE_CHECKING

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    Numeric,
    String,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from _app.database.base import Base, UUIDPrimaryKeyMixin, utc_now

if TYPE_CHECKING:
    from _app.models.product import Product
    from _app.models.seller import Seller


class Listing(UUIDPrimaryKeyMixin, Base):
    """Seller-specific product availability, pricing, and verified purchase link."""

    __tablename__ = "listings"
    __table_args__ = (
        CheckConstraint(
            "stock_status IN ('in_stock', 'out_of_stock', 'limited', 'unknown')",
            name="ck_listings_stock_status",
        ),
        CheckConstraint(
            "listing_status IN ('pending', 'approved', 'rejected', 'suspended')",
            name="ck_listings_status",
        ),
        Index("ix_listings_product_seller", "product_id", "seller_id"),
        Index("ix_listings_status_price", "listing_status", "price"),
    )

    product_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey("products.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    seller_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey("sellers.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    price: Mapped[Decimal] = mapped_column(Numeric(10, 2), nullable=False)
    currency: Mapped[str] = mapped_column(String(10), nullable=False, default="INR")
    pack_size: Mapped[str] = mapped_column(String(64), nullable=False)
    unit: Mapped[str] = mapped_column(String(32), nullable=False)
    stock_status: Mapped[str] = mapped_column(
        String(32), nullable=False, default="unknown"
    )
    purchase_url: Mapped[str | None] = mapped_column(String(500), nullable=True)
    listing_status: Mapped[str] = mapped_column(
        String(32), nullable=False, default="pending", index=True
    )
    last_verified_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    is_demo: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=utc_now,
        nullable=False,
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=utc_now,
        onupdate=utc_now,
        nullable=False,
    )

    product: Mapped["Product"] = relationship(back_populates="listings", lazy="select")
    seller: Mapped["Seller"] = relationship(back_populates="listings", lazy="select")
