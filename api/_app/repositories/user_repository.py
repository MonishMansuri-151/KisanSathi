"""User database repository."""

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from _app.core.security import SupportedLanguage, UserRole
from _app.models.user import User


class UserRepository:
    """Encapsulates SQLAlchemy persistence queries for User accounts."""

    def __init__(self, db: Session) -> None:
        self.db = db

    def get_by_id(self, user_id: str) -> User | None:
        """Fetch a user by internal UUID primary key."""
        return self.db.scalar(select(User).where(User.id == user_id))

    def get_by_firebase_uid(self, firebase_uid: str) -> User | None:
        """Fetch a user by unique Firebase UID."""
        return self.db.scalar(select(User).where(User.firebase_uid == firebase_uid))

    def get_or_create_farmer(
        self,
        *,
        firebase_uid: str,
        email: str | None,
        phone: str | None,
        display_name: str | None,
    ) -> tuple[User, bool]:
        """Return existing user or create a farmer account safely under concurrency."""
        existing = self.get_by_firebase_uid(firebase_uid)
        if existing is not None:
            return existing, False

        user = User(
            firebase_uid=firebase_uid,
            email=email,
            phone=phone,
            display_name=display_name,
            role=UserRole.FARMER.value,
            language=SupportedLanguage.EN.value,
            is_active=True,
        )
        try:
            self.db.add(user)
            self.db.commit()
            self.db.refresh(user)
            return user, True
        except IntegrityError:
            self.db.rollback()
            existing = self.get_by_firebase_uid(firebase_uid)
            if existing is not None:
                return existing, False
            raise

    def update_profile(
        self,
        user: User,
        *,
        display_name: str | None = None,
        language: str | None = None,
        phone: str | None = None,
        update_display_name: bool = False,
        update_language: bool = False,
        update_phone: bool = False,
    ) -> User:
        """Persist allowed self-service user profile updates."""
        if update_display_name:
            user.display_name = display_name
        if update_language and language is not None:
            user.language = language
        if update_phone:
            user.phone = phone

        self.db.add(user)
        self.db.commit()
        self.db.refresh(user)
        return user
