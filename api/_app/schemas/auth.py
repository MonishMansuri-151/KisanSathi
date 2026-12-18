"""Verified Firebase identity schemas."""

from pydantic import BaseModel, Field

from _app.schemas.user import UserProfileResponse


class VerifiedUserResponse(BaseModel):
    """Verified Firebase identity payload returned by token verification."""

    uid: str = Field(description="Verified Firebase user UID.")
    email: str | None = Field(default=None, description="Verified email address if present.")
    email_verified: bool = Field(default=False, description="Whether Firebase marks email verified.")
    phone_number: str | None = Field(default=None, description="Verified phone number in E.164 format.")
    name: str | None = Field(default=None, description="Display name from identity provider.")
    picture: str | None = Field(default=None, description="Profile avatar URL if provided.")
    sign_in_provider: str | None = Field(
        default=None, description="Firebase sign-in provider (e.g., google.com, phone)."
    )


class MeResponse(VerifiedUserResponse):
    """Combined verified Firebase identity and synchronized database user profile."""

    user: UserProfileResponse = Field(description="Persisted KisanSathi database user record.")
