"""User synchronization and self-service profile endpoints."""

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from _app.dependencies.auth import get_current_db_user, get_verified_firebase_user
from _app.dependencies.database import get_db
from _app.models.user import User
from _app.schemas.auth import VerifiedUserResponse
from _app.schemas.user import (
    UserProfileResponse,
    UserProfileUpdateRequest,
    UserSyncResponse,
)
from _app.services.user_service import UserService

router = APIRouter(prefix="/users", tags=["users"])


@router.post("/sync", response_model=UserSyncResponse)
def sync_user(
    verified: VerifiedUserResponse = Depends(get_verified_firebase_user),
    db: Session = Depends(get_db),
) -> UserSyncResponse:
    """Synchronize the authenticated Firebase user with a persisted farmer record."""
    user, created = UserService(db).sync_verified_user(verified)
    return UserSyncResponse(
        created=created,
        user=UserProfileResponse.model_validate(user),
    )


@router.get("/me", response_model=UserProfileResponse)
def get_my_profile(
    current_user: User = Depends(get_current_db_user),
) -> UserProfileResponse:
    """Return the authenticated caller's persisted database profile."""
    return UserProfileResponse.model_validate(current_user)


@router.patch("/me", response_model=UserProfileResponse)
def update_my_profile(
    payload: UserProfileUpdateRequest,
    verified: VerifiedUserResponse = Depends(get_verified_firebase_user),
    current_user: User = Depends(get_current_db_user),
    db: Session = Depends(get_db),
) -> UserProfileResponse:
    """Update allowed self-service profile fields for the authenticated caller."""
    updated = UserService(db).update_own_profile(current_user, verified, payload)
    return UserProfileResponse.model_validate(updated)
