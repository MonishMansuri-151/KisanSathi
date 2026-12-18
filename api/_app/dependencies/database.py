"""Database session dependency re-exports."""

from _app.database.session import get_db

__all__ = ["get_db"]
