"""Centralized SQLAlchemy engine, session factory, and FastAPI dependency."""

from collections.abc import Generator
from functools import lru_cache
from typing import Any

from sqlalchemy import Engine, create_engine, event
from sqlalchemy.orm import Session, sessionmaker

from _app.core.config import Settings, get_settings


def _configure_sqlite_pragmas(dbapi_connection: Any, _connection_record: Any) -> None:
    """Ensure SQLite enforces foreign key constraints on every connection."""
    cursor = dbapi_connection.cursor()
    cursor.execute("PRAGMA foreign_keys=ON")
    cursor.close()


def build_engine(settings: Settings) -> Engine:
    """Create a SQLAlchemy engine for local SQLite or production Turso/libSQL."""
    database_url = settings.effective_database_url
    connect_args: dict[str, Any] = {}

    if settings.is_sqlite:
        connect_args["check_same_thread"] = False
    elif settings.is_turso and settings.turso_auth_token.strip():
        connect_args["auth_token"] = settings.turso_auth_token.strip()

    engine = create_engine(
        database_url,
        connect_args=connect_args,
        pool_pre_ping=True,
        future=True,
    )

    if settings.is_sqlite:
        event.listen(engine, "connect", _configure_sqlite_pragmas)

    return engine


@lru_cache(maxsize=1)
def get_engine() -> Engine:
    """Return singleton SQLAlchemy engine configured from environment settings."""
    return build_engine(get_settings())


@lru_cache(maxsize=1)
def get_session_factory() -> sessionmaker[Session]:
    """Return singleton SQLAlchemy session factory."""
    return sessionmaker(
        bind=get_engine(),
        autoflush=False,
        autocommit=False,
        expire_on_commit=False,
        class_=Session,
    )


def get_db() -> Generator[Session, None, None]:
    """Provide a scoped database session per request with automatic cleanup."""
    session_factory = get_session_factory()
    db = session_factory()
    try:
        yield db
    except Exception:
        db.rollback()
        raise
    finally:
        db.close()


def dispose_engine() -> None:
    """Dispose the singleton engine and clear cached session factory on shutdown."""
    if get_engine.cache_info().currsize > 0:
        get_engine().dispose()
    get_session_factory.cache_clear()
    get_engine.cache_clear()
