"""User ORM model representing authenticated Firebase accounts."""

from typing import TYPE_CHECKING

from sqlalchemy import Boolean, CheckConstraint, String
from sqlalchemy.orm import Mapped, mapped_column, relationship

from _app.database.base import Base, TimestampMixin, UUIDPrimaryKeyMixin

if TYPE_CHECKING:
    from _app.models.audit_log import AuditLog
    from _app.models.diagnosis import Diagnosis
    from _app.models.review import Review
    from _app.models.seller import Seller


class User(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Application user linked to a verified Firebase UID."""

    __tablename__ = "users"
    __table_args__ = (
        CheckConstraint("role IN ('farmer', 'seller', 'admin')", name="ck_users_role"),
        CheckConstraint("language IN ('en', 'hi', 'raj')", name="ck_users_language"),
    )

    firebase_uid: Mapped[str] = mapped_column(
        String(128),
        unique=True,
        index=True,
        nullable=False,
    )
    phone: Mapped[str | None] = mapped_column(String(32), nullable=True)
    email: Mapped[str | None] = mapped_column(String(255), nullable=True)
    display_name: Mapped[str | None] = mapped_column(String(120), nullable=True)
    role: Mapped[str] = mapped_column(String(20), nullable=False, default="farmer")
    language: Mapped[str] = mapped_column(String(10), nullable=False, default="en")
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)

    diagnoses: Mapped[list["Diagnosis"]] = relationship(
        back_populates="user",
        lazy="select",
    )
    seller_profile: Mapped["Seller | None"] = relationship(
        back_populates="user",
        foreign_keys="Seller.user_id",
        uselist=False,
        lazy="select",
    )
    reviews: Mapped[list["Review"]] = relationship(
        back_populates="user",
        lazy="select",
    )
    audit_logs: Mapped[list["AuditLog"]] = relationship(
        back_populates="actor_user",
        lazy="select",
    )
