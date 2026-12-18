"""Authentication identity endpoint integrated with database user sync."""

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from _app.dependencies.auth import get_verified_firebase_user
from _app.dependencies.database import get_db
from _app.schemas.auth import MeResponse, VerifiedUserResponse
from _app.schemas.user import UserProfileResponse
from _app.services.user_service import UserService

router = APIRouter(tags=["auth"])


@router.get("/me", response_model=MeResponse)
def get_me(
    verified: VerifiedUserResponse = Depends(get_verified_firebase_user),
    db: Session = Depends(get_db),
) -> MeResponse:
    """Verify Firebase token, synchronize database account, and return identity."""
    user, _created = UserService(db).sync_verified_user(verified)
    return MeResponse(
        **verified.model_dump(),
        user=UserProfileResponse.model_validate(user),
    )
