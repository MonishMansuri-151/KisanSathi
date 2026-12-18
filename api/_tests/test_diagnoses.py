"""Tests for Phase 4 AI Crop Doctor schemas, image validation, persistence, and Gemini error handling."""

import asyncio
from collections.abc import Generator
from pathlib import Path
from types import SimpleNamespace
from typing import Any

from fastapi.testclient import TestClient
from google.genai import errors as genai_errors
from pydantic import ValidationError
import pytest
from sqlalchemy import create_engine, event, select
from sqlalchemy.orm import Session, sessionmaker

from api.index import app
from _app.core.config import Settings, get_settings
from _app.core.security import SupportedLanguage
from _app.database.base import Base
from _app.dependencies.database import get_db
from _app.models import AuditLog, Diagnosis
from _app.routers.diagnoses import _gemini_provider_dep
from _app.schemas.diagnosis import GeminiDiagnosisPayload
from _app.services.gemini_service import GeminiService
from _app.services.image_validator import ValidatedImage

client = TestClient(app, raise_server_exceptions=False)

VALID_JPEG_BYTES = b"\xff\xd8\xff\xe0\x00\x10JFIF\x00\x01\x01\x00\x00\x01\x00\x01\x00\x00"
VALID_PNG_BYTES = b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01"
VALID_WEBP_BYTES = b"RIFF\x24\x00\x00\x00WEBPVP8 \x18\x00\x00\x00"


def _sample_ai_payload(**overrides: Any) -> dict[str, Any]:
    base: dict[str, Any] = {
        "category": "disease",
        "condition_name": "Early Blight",
        "scientific_name": "Alternaria solani",
        "affected_crop": "Tomato",
        "confidence": 0.78,
        "top_alternatives": [
            {"condition_name": "Septoria Leaf Spot", "reason": "Similar foliar spotting"}
        ],
        "visible_symptoms": ["Concentric brown rings on older leaves"],
        "likely_causes": ["Warm humid weather"],
        "severity": "medium",
        "spread_risk": "medium",
        "organic_treatments": ["Remove heavily affected lower leaves"],
        "cultural_practices": ["Water at the base rather than overhead"],
        "preventive_measures": ["Rotate crops next season"],
        "chemical_active_ingredients": ["Mancozeb"],
        "needs_expert_referral": False,
        "referral_reason": None,
        "disclaimer": "AI-generated preliminary assessment. Consult an agricultural expert for confirmation.",
    }
    base.update(overrides)
    return base


class FakeVisionProvider:
    def __init__(self, payload: GeminiDiagnosisPayload) -> None:
        self.payload = payload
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
        self.calls.append(
            {
                "image_count": len(images),
                "mime_types": [img.mime_type for img in images],
                "crop_name": crop_name,
                "growth_stage": growth_stage,
                "language": language,
                "symptoms": symptoms,
                "district": district,
            }
        )
        return self.payload


@pytest.fixture()
def diag_db(tmp_path: Path) -> Generator[sessionmaker[Session], None, None]:
    db_file = tmp_path / "phase4_test.db"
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

    def configured_settings() -> Settings:
        return Settings(
            FIREBASE_PROJECT_ID="demo-project",
            FIREBASE_CLIENT_EMAIL="firebase-adminsdk@demo-project.iam.gserviceaccount.com",
            FIREBASE_PRIVATE_KEY="-----BEGIN PRIVATE KEY-----\\nTEST\\n-----END PRIVATE KEY-----",
            GEMINI_API_KEY="test-gemini-key",
            GEMINI_MODEL="gemini-2.5-flash",
            MAX_DIAGNOSIS_IMAGE_BYTES=1024 * 1024,
        )

    app.dependency_overrides[get_db] = override_get_db
    app.dependency_overrides[get_settings] = configured_settings
    try:
        yield TestingSession
    finally:
        app.dependency_overrides.clear()
        engine.dispose()


def test_pydantic_schema_validation_and_safety_rules() -> None:
    valid = GeminiDiagnosisPayload.model_validate(_sample_ai_payload())
    assert valid.category == "disease"
    assert valid.needs_expert_referral is False

    # Low confidence forces expert referral
    low_conf = GeminiDiagnosisPayload.model_validate(_sample_ai_payload(confidence=0.45))
    assert low_conf.needs_expert_referral is True
    assert low_conf.referral_reason is not None

    # Unclear category forces expert referral
    unclear = GeminiDiagnosisPayload.model_validate(_sample_ai_payload(category="unclear"))
    assert unclear.needs_expert_referral is True

    # Invalid enum and out-of-range confidence fail validation
    with pytest.raises(ValidationError):
        GeminiDiagnosisPayload.model_validate(_sample_ai_payload(category="unknown_type"))

    with pytest.raises(ValidationError):
        GeminiDiagnosisPayload.model_validate(_sample_ai_payload(severity="critical"))

    with pytest.raises(ValidationError):
        GeminiDiagnosisPayload.model_validate(_sample_ai_payload(confidence=1.5))


def test_image_validation_rejects_invalid_count_format_empty_and_oversized(
    diag_db: sessionmaker[Session],
) -> None:
    provider = FakeVisionProvider(GeminiDiagnosisPayload.model_validate(_sample_ai_payload()))
    app.dependency_overrides[_gemini_provider_dep] = lambda: provider

    # >3 images rejected
    too_many = client.post(
        "/api/v1/diagnoses",
        data={"crop_name": "Tomato", "language": "en"},
        files=[
            ("images", ("a.jpg", VALID_JPEG_BYTES, "image/jpeg")),
            ("images", ("b.png", VALID_PNG_BYTES, "image/png")),
            ("images", ("c.webp", VALID_WEBP_BYTES, "image/webp")),
            ("images", ("d.jpg", VALID_JPEG_BYTES, "image/jpeg")),
        ],
    )
    assert too_many.status_code == 400
    assert too_many.json()["error"]["code"] == "TOO_MANY_IMAGES"

    # Spoofed extension / Content-Type rejected by magic bytes
    spoofed = client.post(
        "/api/v1/diagnoses",
        data={"crop_name": "Tomato", "language": "en"},
        files=[("images", ("fake.jpg", b"not-actually-an-image-bytes", "image/jpeg"))],
    )
    assert spoofed.status_code == 400
    assert spoofed.json()["error"]["code"] == "UNSUPPORTED_IMAGE_FORMAT"

    # Empty image rejected
    empty_file = client.post(
        "/api/v1/diagnoses",
        data={"crop_name": "Tomato", "language": "en"},
        files=[("images", ("empty.jpg", b"", "image/jpeg"))],
    )
    assert empty_file.status_code == 400
    assert empty_file.json()["error"]["code"] == "EMPTY_IMAGE_FILE"

    # Oversized image rejected
    oversized_bytes = VALID_JPEG_BYTES + (b"\x00" * (1024 * 1024 + 50))
    oversized = client.post(
        "/api/v1/diagnoses",
        data={"crop_name": "Tomato", "language": "en"},
        files=[("images", ("big.jpg", oversized_bytes, "image/jpeg"))],
    )
    assert oversized.status_code == 413
    assert oversized.json()["error"]["code"] == "IMAGE_TOO_LARGE"

    # Blank crop name rejected
    blank_crop = client.post(
        "/api/v1/diagnoses",
        data={"crop_name": "   ", "language": "en"},
        files=[("images", ("leaf.jpg", VALID_JPEG_BYTES, "image/jpeg"))],
    )
    assert blank_crop.status_code == 422


def test_guest_diagnosis_returns_result_without_db_persistence(
    diag_db: sessionmaker[Session],
) -> None:
    provider = FakeVisionProvider(GeminiDiagnosisPayload.model_validate(_sample_ai_payload()))
    app.dependency_overrides[_gemini_provider_dep] = lambda: provider

    response = client.post(
        "/api/v1/diagnoses",
        data={
            "crop_name": "Tomato",
            "growth_stage": "Vegetative",
            "language": "hi",
            "district": "Jaipur",
            "symptoms": "Brown spots on lower leaves",
        },
        files=[
            ("images", ("leaf1.jpg", VALID_JPEG_BYTES, "image/jpeg")),
            ("images", ("leaf2.png", VALID_PNG_BYTES, "image/png")),
        ],
    )

    assert response.status_code == 200
    body = response.json()
    assert body["persisted"] is False
    assert body["diagnosis_id"] is None
    assert body["crop_name"] == "Tomato"
    assert body["language"] == "hi"
    assert body["result"]["condition_name"] == "Early Blight"
    assert provider.calls[0]["mime_types"] == ["image/jpeg", "image/png"]

    with diag_db() as db:
        assert db.scalars(select(Diagnosis)).all() == []


def test_authenticated_diagnosis_persists_without_storing_images(
    diag_db: sessionmaker[Session], monkeypatch: Any
) -> None:
    provider = FakeVisionProvider(GeminiDiagnosisPayload.model_validate(_sample_ai_payload()))
    app.dependency_overrides[_gemini_provider_dep] = lambda: provider

    monkeypatch.setattr(
        "_app.dependencies.auth.verify_firebase_token",
        lambda _token, _settings: {
            "uid": "auth-farmer-uid",
            "email": "farmer@example.com",
            "email_verified": True,
            "name": "Sita Devi",
            "firebase": {"sign_in_provider": "google.com"},
        },
    )

    response = client.post(
        "/api/v1/diagnoses",
        headers={"Authorization": "Bearer valid-token"},
        data={
            "crop_name": "Wheat",
            "language": "raj",
            "district": "Sikar",
        },
        files=[("images", ("crop.webp", VALID_WEBP_BYTES, "image/webp"))],
    )

    assert response.status_code == 200
    body = response.json()
    assert body["persisted"] is True
    assert isinstance(body["diagnosis_id"], str)

    with diag_db() as db:
        saved = db.scalar(select(Diagnosis).where(Diagnosis.id == body["diagnosis_id"]))
        assert saved is not None
        assert saved.crop == "Wheat"
        assert saved.language == "raj"
        assert saved.thumbnail_b64 is None
        assert saved.result_json["condition_name"] == "Early Blight"

        logs = db.scalars(select(AuditLog).where(AuditLog.resource_id == saved.id)).all()
        assert len(logs) == 1
        assert logs[0].action == "diagnosis.created"


def test_invalid_bearer_token_returns_401_and_does_not_fallback_to_guest(
    diag_db: sessionmaker[Session],
) -> None:
    provider = FakeVisionProvider(GeminiDiagnosisPayload.model_validate(_sample_ai_payload()))
    app.dependency_overrides[_gemini_provider_dep] = lambda: provider

    response = client.post(
        "/api/v1/diagnoses",
        headers={"Authorization": "Bearer "},
        data={"crop_name": "Tomato", "language": "en"},
        files=[("images", ("leaf.jpg", VALID_JPEG_BYTES, "image/jpeg"))],
    )
    assert response.status_code == 401
    assert response.json()["error"]["code"] == "UNAUTHORIZED"

    basic_response = client.post(
        "/api/v1/diagnoses",
        headers={"Authorization": "Basic dXNlcjpwYXNz"},
        data={"crop_name": "Tomato", "language": "en"},
        files=[("images", ("leaf.jpg", VALID_JPEG_BYTES, "image/jpeg"))],
    )
    assert basic_response.status_code == 401
    assert basic_response.json()["error"]["code"] == "UNAUTHORIZED"


def test_gemini_service_error_handling(monkeypatch: Any) -> None:
    images = [ValidatedImage(data=VALID_JPEG_BYTES, mime_type="image/jpeg")]

    # Missing API key / model
    unconfigured = GeminiService(Settings(GEMINI_API_KEY="", GEMINI_MODEL=""))
    with pytest.raises(Exception) as exc_info:
        asyncio.run(
            unconfigured.analyze_crop_images(
                images=images,
                crop_name="Tomato",
                growth_stage=None,
                language=SupportedLanguage.EN,
                symptoms=None,
                district=None,
            )
        )
    assert getattr(exc_info.value, "code", None) == "GEMINI_NOT_CONFIGURED"
    assert getattr(exc_info.value, "status_code", None) == 503

    configured = GeminiService(
        Settings(GEMINI_API_KEY="secret-key", GEMINI_MODEL="gemini-2.5-flash", GEMINI_TIMEOUT_SECONDS=1.0)
    )

    # Invalid JSON from Gemini
    monkeypatch.setattr(configured, "_call_gemini_sync", lambda **_kw: "{bad json")
    with pytest.raises(Exception) as json_err:
        asyncio.run(
            configured.analyze_crop_images(
                images=images,
                crop_name="Tomato",
                growth_stage=None,
                language=SupportedLanguage.EN,
                symptoms=None,
                district=None,
            )
        )
    assert getattr(json_err.value, "code", None) == "INVALID_AI_RESPONSE"
    assert getattr(json_err.value, "status_code", None) == 502

    # Rate limit APIError
    def raise_rate_limit(**_kw: Any) -> str:
        raise genai_errors.APIError(429, SimpleNamespace(text="rate limit"), None)

    monkeypatch.setattr(configured, "_call_gemini_sync", raise_rate_limit)
    with pytest.raises(Exception) as rate_err:
        asyncio.run(
            configured.analyze_crop_images(
                images=images,
                crop_name="Tomato",
                growth_stage=None,
                language=SupportedLanguage.EN,
                symptoms=None,
                district=None,
            )
        )
    assert getattr(rate_err.value, "code", None) == "AI_RATE_LIMITED"
    assert getattr(rate_err.value, "status_code", None) == 429

    # Timeout handling
    def slow_call(**_kw: Any) -> str:
        import time

        time.sleep(1.5)
        return "{}"

    fast_timeout = GeminiService(
        Settings(GEMINI_API_KEY="secret-key", GEMINI_MODEL="gemini-2.5-flash", GEMINI_TIMEOUT_SECONDS=0.05)
    )
    monkeypatch.setattr(fast_timeout, "_call_gemini_sync", slow_call)
    with pytest.raises(Exception) as timeout_err:
        asyncio.run(
            fast_timeout.analyze_crop_images(
                images=images,
                crop_name="Tomato",
                growth_stage=None,
                language=SupportedLanguage.EN,
                symptoms=None,
                district=None,
            )
        )
    assert getattr(timeout_err.value, "code", None) == "AI_TIMEOUT"
    assert getattr(timeout_err.value, "status_code", None) == 504


def test_get_diagnosis_detail_enforces_ownership_and_auth(
    diag_db: sessionmaker[Session], monkeypatch: Any
) -> None:
    provider = FakeVisionProvider(GeminiDiagnosisPayload.model_validate(_sample_ai_payload()))
    app.dependency_overrides[_gemini_provider_dep] = lambda: provider

    tokens = {
        "tok-owner": {
            "uid": "owner-uid-1",
            "email": "owner@example.com",
            "email_verified": True,
            "name": "Owner",
            "firebase": {"sign_in_provider": "google.com"},
        },
        "tok-other": {
            "uid": "other-uid-2",
            "email": "other@example.com",
            "email_verified": True,
            "name": "Other",
            "firebase": {"sign_in_provider": "google.com"},
        },
    }
    monkeypatch.setattr(
        "_app.dependencies.auth.verify_firebase_token",
        lambda token, _settings: tokens[token],
    )

    created = client.post(
        "/api/v1/diagnoses",
        headers={"Authorization": "Bearer tok-owner"},
        data={"crop_name": "Tomato", "language": "en", "district": "Jaipur"},
        files=[("images", ("leaf.jpg", VALID_JPEG_BYTES, "image/jpeg"))],
    )
    assert created.status_code == 200
    diagnosis_id = created.json()["diagnosis_id"]

    # Owner can fetch their own diagnosis
    owner_get = client.get(
        f"/api/v1/diagnoses/{diagnosis_id}",
        headers={"Authorization": "Bearer tok-owner"},
    )
    assert owner_get.status_code == 200
    assert owner_get.json()["diagnosis_id"] == diagnosis_id
    assert owner_get.json()["result"]["condition_name"] == "Early Blight"
    assert owner_get.json()["district"] == "Jaipur"

    # Another authenticated user cannot access owner's record
    other_get = client.get(
        f"/api/v1/diagnoses/{diagnosis_id}",
        headers={"Authorization": "Bearer tok-other"},
    )
    assert other_get.status_code == 404
    assert other_get.json()["error"]["code"] == "DIAGNOSIS_NOT_FOUND"

    # Missing diagnosis returns 404
    missing_get = client.get(
        "/api/v1/diagnoses/00000000-0000-0000-0000-000000000000",
        headers={"Authorization": "Bearer tok-owner"},
    )
    assert missing_get.status_code == 404
    assert missing_get.json()["error"]["code"] == "DIAGNOSIS_NOT_FOUND"

    # Unauthenticated/guest caller gets 401
    anon_get = client.get(f"/api/v1/diagnoses/{diagnosis_id}")
    assert anon_get.status_code == 401
