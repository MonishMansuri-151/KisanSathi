"""Tests for Phase 10 diagnosis history retrieval, idempotent sync, and deletion."""

from collections.abc import Generator
from pathlib import Path
from typing import Any

from fastapi.testclient import TestClient
import pytest
from sqlalchemy import create_engine, event, select
from sqlalchemy.orm import Session, sessionmaker

from api.index import app
from _app.core.security import SupportedLanguage
from _app.database.base import Base
from _app.dependencies.database import get_db
from _app.models import AuditLog, Diagnosis
from _app.routers.diagnoses import _gemini_provider_dep
from _app.schemas.diagnosis import GeminiDiagnosisPayload
from _app.services.image_validator import ValidatedImage

client = TestClient(app, raise_server_exceptions=False)

VALID_JPEG_BYTES = b"\xff\xd8\xff\xe0\x00\x10JFIF\x00\x01\x01\x00\x00\x01\x00\x01\x00\x00"


def _sample_ai_payload(condition_name: str = "Early Blight", crop: str = "Tomato") -> dict[str, Any]:
    return {
        "category": "disease",
        "condition_name": condition_name,
        "scientific_name": "Alternaria solani",
        "affected_crop": crop,
        "confidence": 0.84,
        "top_alternatives": [],
        "visible_symptoms": ["Brown concentric spots"],
        "likely_causes": ["Humid weather"],
        "severity": "medium",
        "spread_risk": "medium",
        "organic_treatments": ["Prune infected leaves"],
        "cultural_practices": ["Improve airflow"],
        "preventive_measures": ["Crop rotation"],
        "chemical_active_ingredients": ["Mancozeb"],
        "needs_expert_referral": False,
        "referral_reason": None,
        "disclaimer": "AI-generated preliminary assessment. Consult an agricultural expert for confirmation.",
    }


class CountingVisionProvider:
    def __init__(self) -> None:
        self.calls: list[dict[str, Any]] = []

    async def analyze_crop_images(
        self,
        *,
        images: list[ValidatedImage],
        crop_name: str,
        growth_stage: str | None,
        language: SupportedLanguage,
        symptoms: str | None,
        district: str | None,
    ) -> GeminiDiagnosisPayload:
        self.calls.append({"crop": crop_name, "image_count": len(images), "lang": language})
        cond = "Rust" if crop_name.lower() == "wheat" else "Early Blight"
        return GeminiDiagnosisPayload.model_validate(_sample_ai_payload(cond, crop_name))


@pytest.fixture()
def history_db(tmp_path: Path) -> Generator[sessionmaker[Session], None, None]:
    db_file = tmp_path / "phase10_history_test.db"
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
    TestingSession = sessionmaker(bind=engine, autoflush=False, autocommit=False)

    def override_get_db() -> Generator[Session, None, None]:
        db = TestingSession()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_get_db
    yield TestingSession
    app.dependency_overrides.clear()
    Base.metadata.drop_all(bind=engine)
    engine.dispose()


def _mock_auth(monkeypatch: pytest.MonkeyPatch) -> None:
    tokens = {
        "tok-user-a": {
            "uid": "firebase-user-a",
            "email": "a@example.com",
            "email_verified": True,
            "name": "Farmer A",
            "firebase": {"sign_in_provider": "google.com"},
        },
        "tok-user-b": {
            "uid": "firebase-user-b",
            "email": "b@example.com",
            "email_verified": True,
            "name": "Farmer B",
            "firebase": {"sign_in_provider": "google.com"},
        },
    }
    monkeypatch.setattr(
        "_app.dependencies.auth.verify_firebase_token",
        lambda token, _settings: tokens[token],
    )


def test_idempotent_sync_prevents_duplicate_diagnosis_records(
    history_db: sessionmaker[Session], monkeypatch: pytest.MonkeyPatch
) -> None:
    _mock_auth(monkeypatch)
    provider = CountingVisionProvider()
    app.dependency_overrides[_gemini_provider_dep] = lambda: provider

    client_req_id = "queue-uuid-12345"

    first = client.post(
        "/api/v1/diagnoses",
        headers={"Authorization": "Bearer tok-user-a"},
        data={
            "crop_name": "Tomato",
            "language": "en",
            "client_request_id": client_req_id,
        },
        files=[("images", ("leaf.jpg", VALID_JPEG_BYTES, "image/jpeg"))],
    )
    assert first.status_code == 200
    body1 = first.json()
    assert body1["persisted"] is True
    assert body1["client_request_id"] == client_req_id

    # Retry with the same client_request_id must return existing DB record without invoking Gemini again.
    second = client.post(
        "/api/v1/diagnoses",
        headers={"Authorization": "Bearer tok-user-a"},
        data={
            "crop_name": "Tomato",
            "language": "en",
            "client_request_id": client_req_id,
        },
        files=[("images", ("leaf.jpg", VALID_JPEG_BYTES, "image/jpeg"))],
    )
    assert second.status_code == 200
    body2 = second.json()
    assert body2["diagnosis_id"] == body1["diagnosis_id"]
    assert len(provider.calls) == 1

    with history_db() as db:
        rows = db.scalars(select(Diagnosis)).all()
        assert len(rows) == 1


def test_authenticated_history_listing_isolation_and_deletion(
    history_db: sessionmaker[Session], monkeypatch: pytest.MonkeyPatch
) -> None:
    _mock_auth(monkeypatch)
    provider = CountingVisionProvider()
    app.dependency_overrides[_gemini_provider_dep] = lambda: provider

    # Unauthenticated/guest cannot access history or delete endpoints
    assert client.get("/api/v1/diagnoses").status_code == 401
    assert client.delete("/api/v1/diagnoses/some-id").status_code == 401

    r1 = client.post(
        "/api/v1/diagnoses",
        headers={"Authorization": "Bearer tok-user-a"},
        data={"crop_name": "Tomato", "language": "en"},
        files=[("images", ("t.jpg", VALID_JPEG_BYTES, "image/jpeg"))],
    )
    r2 = client.post(
        "/api/v1/diagnoses",
        headers={"Authorization": "Bearer tok-user-a"},
        data={"crop_name": "Wheat", "language": "hi"},
        files=[("images", ("w.jpg", VALID_JPEG_BYTES, "image/jpeg"))],
    )
    r_b = client.post(
        "/api/v1/diagnoses",
        headers={"Authorization": "Bearer tok-user-b"},
        data={"crop_name": "Mustard", "language": "en"},
        files=[("images", ("m.jpg", VALID_JPEG_BYTES, "image/jpeg"))],
    )
    assert r1.status_code == r2.status_code == r_b.status_code == 200

    # User A sees only their 2 records, newest first
    list_a = client.get("/api/v1/diagnoses", headers={"Authorization": "Bearer tok-user-a"})
    assert list_a.status_code == 200
    body_a = list_a.json()
    assert body_a["total"] == 2
    assert [item["crop_name"] for item in body_a["items"]] == ["Wheat", "Tomato"]

    # Crop filter works
    filtered_a = client.get(
        "/api/v1/diagnoses",
        headers={"Authorization": "Bearer tok-user-a"},
        params={"crop": "Wheat"},
    )
    assert filtered_a.status_code == 200
    assert filtered_a.json()["total"] == 1
    assert filtered_a.json()["items"][0]["crop_name"] == "Wheat"

    # Invalid date format rejected cleanly
    bad_date = client.get(
        "/api/v1/diagnoses",
        headers={"Authorization": "Bearer tok-user-a"},
        params={"date_from": "18-12-2026"},
    )
    assert bad_date.status_code == 400
    assert bad_date.json()["error"]["code"] == "INVALID_DATE_FILTER"

    diag_a1_id = r1.json()["diagnosis_id"]

    # User B cannot delete User A's record
    cross_delete = client.delete(
        f"/api/v1/diagnoses/{diag_a1_id}",
        headers={"Authorization": "Bearer tok-user-b"},
    )
    assert cross_delete.status_code == 404

    # User A deletes their own record and gets confirmation + audit log
    own_delete = client.delete(
        f"/api/v1/diagnoses/{diag_a1_id}",
        headers={"Authorization": "Bearer tok-user-a"},
    )
    assert own_delete.status_code == 200
    assert own_delete.json() == {"deleted": True, "diagnosis_id": diag_a1_id}

    # Deleted record returns 404 on detail lookup
    after_get = client.get(
        f"/api/v1/diagnoses/{diag_a1_id}",
        headers={"Authorization": "Bearer tok-user-a"},
    )
    assert after_get.status_code == 404

    with history_db() as db:
        del_logs = db.scalars(
            select(AuditLog).where(
                AuditLog.action == "diagnosis.deleted",
                AuditLog.resource_id == diag_a1_id,
            )
        ).all()
        assert len(del_logs) == 1


def test_ai_and_stt_rate_limit_enforced_per_minute() -> None:
    from _app.core.config import Settings, get_settings
    from _app.dependencies.rate_limit import clear_rate_limits

    clear_rate_limits()
    limited_settings = Settings(
        ai_rate_limit_per_minute=2,
        stt_rate_limit_per_minute=2,
        _env_file=None,  # type: ignore[call-arg]
    )
    app.dependency_overrides[get_settings] = lambda: limited_settings
    provider = CountingVisionProvider()
    app.dependency_overrides[_gemini_provider_dep] = lambda: provider

    try:
        for _ in range(2):
            ok = client.post(
                "/api/v1/diagnoses",
                data={"crop_name": "Tomato", "language": "en"},
                files=[("images", ("t.jpg", VALID_JPEG_BYTES, "image/jpeg"))],
            )
            assert ok.status_code == 200

        blocked = client.post(
            "/api/v1/diagnoses",
            data={"crop_name": "Tomato", "language": "en"},
            files=[("images", ("t.jpg", VALID_JPEG_BYTES, "image/jpeg"))],
        )
        assert blocked.status_code == 429
        assert blocked.json()["error"]["code"] == "RATE_LIMITED"
    finally:
        clear_rate_limits()
        app.dependency_overrides.clear()
