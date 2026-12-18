"""Tests for Phase 2/3 Firebase token verification and GET /api/v1/me."""

from collections.abc import Generator
from pathlib import Path
from typing import Any

from fastapi.testclient import TestClient
from firebase_admin import auth as firebase_auth
import pytest
from sqlalchemy import create_engine, event
from sqlalchemy.orm import Session, sessionmaker

from api.index import app
from _app.core.config import Settings, get_settings
from _app.database.base import Base
from _app.dependencies.database import get_db
import _app.models  # noqa: F401

client = TestClient(app, raise_server_exceptions=False)


@pytest.fixture()
def isolated_db(tmp_path: Path) -> Generator[sessionmaker[Session], None, None]:
    db_file = tmp_path / "test_auth.db"
    engine = create_engine(
        f"sqlite:///{db_file.as_posix()}",
        connect_args={"check_same_thread": False},
    )

    @event.listens_for(engine, "connect")
    def enable_fk(dbapi_conn: Any, _rec: Any) -> None:
        cur = dbapi_conn.cursor()
        cur.execute("PRAGMA foreign_keys=ON")
        cur.close()

    Base.metadata.create_all(bind=engine)
    TestingSession = sessionmaker(
        bind=engine, autoflush=False, autocommit=False, expire_on_commit=False
    )

    def override_get_db() -> Generator[Session, None, None]:
        db = TestingSession()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_get_db
    try:
        yield TestingSession
    finally:
        app.dependency_overrides.clear()
        engine.dispose()


def test_me_without_auth_header_returns_401() -> None:
    response = client.get("/api/v1/me")

    assert response.status_code == 401
    body = response.json()
    assert body["error"]["code"] == "UNAUTHORIZED"
    assert body["error"]["status"] == 401


def test_me_with_non_bearer_scheme_returns_401() -> None:
    response = client.get("/api/v1/me", headers={"Authorization": "Basic dXNlcjpwYXNz"})

    assert response.status_code == 401
    assert response.json()["error"]["code"] == "UNAUTHORIZED"


def test_me_with_empty_bearer_token_returns_401() -> None:
    response = client.get("/api/v1/me", headers={"Authorization": "Bearer    "})

    assert response.status_code == 401
    assert response.json()["error"]["code"] == "UNAUTHORIZED"


def test_me_when_firebase_admin_not_configured_returns_503() -> None:
    def unconfigured_settings() -> Settings:
        return Settings(
            FIREBASE_PROJECT_ID="",
            FIREBASE_CLIENT_EMAIL="",
            FIREBASE_PRIVATE_KEY="",
            GOOGLE_APPLICATION_CREDENTIALS="",
        )

    app.dependency_overrides[get_settings] = unconfigured_settings
    try:
        response = client.get("/api/v1/me", headers={"Authorization": "Bearer dummy-token"})
        assert response.status_code == 503
        assert response.json()["error"]["code"] == "AUTH_NOT_CONFIGURED"
    finally:
        app.dependency_overrides.clear()


def test_me_with_valid_verified_token_syncs_and_returns_user_identity(
    isolated_db: sessionmaker[Session], monkeypatch: Any
) -> None:
    def configured_settings() -> Settings:
        return Settings(
            FIREBASE_PROJECT_ID="demo-project",
            FIREBASE_CLIENT_EMAIL="firebase-adminsdk@demo-project.iam.gserviceaccount.com",
            FIREBASE_PRIVATE_KEY="-----BEGIN PRIVATE KEY-----\\nTEST\\n-----END PRIVATE KEY-----",
        )

    def mock_verify(id_token: str, settings: Settings) -> dict[str, Any]:
        assert id_token == "valid-firebase-id-token"
        assert settings.firebase_project_id == "demo-project"
        return {
            "uid": "firebase-uid-123",
            "email": "farmer@example.com",
            "email_verified": True,
            "phone_number": "+919876543210",
            "name": "Asha Patel",
            "picture": "https://example.com/avatar.png",
            "firebase": {"sign_in_provider": "google.com"},
        }

    app.dependency_overrides[get_settings] = configured_settings
    monkeypatch.setattr("_app.dependencies.auth.verify_firebase_token", mock_verify)

    response = client.get(
        "/api/v1/me",
        headers={"Authorization": "Bearer valid-firebase-id-token"},
    )
    assert response.status_code == 200
    body = response.json()
    assert body["uid"] == "firebase-uid-123"
    assert body["email"] == "farmer@example.com"
    assert body["email_verified"] is True
    assert body["phone_number"] == "+919876543210"
    assert body["name"] == "Asha Patel"
    assert body["sign_in_provider"] == "google.com"
    assert body["user"]["firebase_uid"] == "firebase-uid-123"
    assert body["user"]["role"] == "farmer"
    assert body["user"]["language"] == "en"
    assert body["user"]["is_active"] is True


def test_me_with_expired_token_returns_401(monkeypatch: Any) -> None:
    def configured_settings() -> Settings:
        return Settings(
            FIREBASE_PROJECT_ID="demo-project",
            FIREBASE_CLIENT_EMAIL="firebase-adminsdk@demo-project.iam.gserviceaccount.com",
            FIREBASE_PRIVATE_KEY="-----BEGIN PRIVATE KEY-----\\nTEST\\n-----END PRIVATE KEY-----",
        )

    monkeypatch.setattr("_app.core.firebase_admin.get_firebase_app", lambda _s: object())

    def raise_expired(_token: str, app: Any = None) -> dict[str, Any]:
        raise firebase_auth.ExpiredIdTokenError("Token expired", cause=None)

    monkeypatch.setattr("_app.core.firebase_admin.firebase_auth.verify_id_token", raise_expired)
    app.dependency_overrides[get_settings] = configured_settings

    try:
        response = client.get("/api/v1/me", headers={"Authorization": "Bearer expired-token"})
        assert response.status_code == 401
        assert response.json()["error"]["code"] == "TOKEN_EXPIRED"
    finally:
        app.dependency_overrides.clear()


def test_me_with_invalid_token_returns_401(monkeypatch: Any) -> None:
    def configured_settings() -> Settings:
        return Settings(
            FIREBASE_PROJECT_ID="demo-project",
            FIREBASE_CLIENT_EMAIL="firebase-adminsdk@demo-project.iam.gserviceaccount.com",
            FIREBASE_PRIVATE_KEY="-----BEGIN PRIVATE KEY-----\\nTEST\\n-----END PRIVATE KEY-----",
        )

    monkeypatch.setattr("_app.core.firebase_admin.get_firebase_app", lambda _s: object())

    def raise_invalid(_token: str, app: Any = None) -> dict[str, Any]:
        raise firebase_auth.InvalidIdTokenError("Bad signature")

    monkeypatch.setattr("_app.core.firebase_admin.firebase_auth.verify_id_token", raise_invalid)
    app.dependency_overrides[get_settings] = configured_settings

    try:
        response = client.get("/api/v1/me", headers={"Authorization": "Bearer tampered-token"})
        assert response.status_code == 401
        assert response.json()["error"]["code"] == "INVALID_TOKEN"
    finally:
        app.dependency_overrides.clear()
