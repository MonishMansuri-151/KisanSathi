"""User database profile and synchronization schemas."""

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator


class UserProfileResponse(BaseModel):
    """Public representation of a persisted User account."""

    model_config = ConfigDict(from_attributes=True)

    id: str = Field(description="Database UUID primary key.")
    firebase_uid: str = Field(description="Verified Firebase UID.")
    phone: str | None = Field(default=None, description="Verified phone number if present.")
    email: str | None = Field(default=None, description="Email address if present.")
    display_name: str | None = Field(default=None, description="Display name.")
    role: Literal["farmer", "seller", "admin"] = Field(description="Account authorization role.")
    language: Literal["en", "hi", "raj"] = Field(description="Preferred UI/diagnosis language.")
    is_active: bool = Field(description="Whether account is active.")
    created_at: datetime = Field(description="UTC creation timestamp.")
    updated_at: datetime = Field(description="UTC last update timestamp.")


class UserSyncResponse(BaseModel):
    """Response returned by POST /api/v1/users/sync and GET /api/v1/me."""

    created: bool = Field(description="True if a new farmer account was created during sync.")
    user: UserProfileResponse


class UserProfileUpdateRequest(BaseModel):
    """Allowed self-service profile updates (extra fields like role/firebase_uid forbidden)."""

    model_config = ConfigDict(extra="forbid")

    display_name: str | None = Field(default=None, min_length=1, max_length=120)
    language: Literal["en", "hi", "raj"] | None = Field(default=None)
    phone: str | None = Field(
        default=None,
        min_length=7,
        max_length=32,
        description="Accepted only if it matches the verified phone_number claim on the Firebase token.",
    )

    @field_validator("display_name")
    @classmethod
    def strip_display_name(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("display_name cannot be blank.")
        return cleaned

    @field_validator("phone")
    @classmethod
    def strip_phone(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("phone cannot be blank.")
        return cleaned
