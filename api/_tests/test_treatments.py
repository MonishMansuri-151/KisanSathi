"""Tests for Phase 6 TreatmentKnowledge matching, safety rules, ownership, and APIs."""

from collections.abc import Generator
from pathlib import Path
from typing import Any

from fastapi.testclient import TestClient
import pytest
from sqlalchemy import create_engine, event
from sqlalchemy.orm import Session, sessionmaker

from api.index import app
from _app.core.config import Settings, get_settings
from _app.database.base import Base
from _app.database.seed_treatments import seed_demo_treatments
from _app.dependencies.database import get_db
from _app.models import Diagnosis, TreatmentKnowledge, TreatmentRecord, User
from _app.schemas.treatment import TreatmentRecommendationResponse

client = TestClient(app, raise_server_exceptions=False)


@pytest.fixture()
def treatment_db(tmp_path: Path) -> Generator[sessionmaker[Session], None, None]:
    db_file = tmp_path / "phase6_test.db"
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
        )

    app.dependency_overrides[get_db] = override_get_db
    app.dependency_overrides[get_settings] = configured_settings

    with TestingSession() as db:
        seed_demo_treatments(db)

    try:
        yield TestingSession
    finally:
        app.dependency_overrides.clear()
        engine.dispose()


def _create_user_and_diagnosis(
    db: Session,
    *,
    firebase_uid: str,
    crop: str = "Tomato",
    category: str = "disease",
    condition_name: str = "Early Blight",
    confidence: float = 0.82,
    severity: str = "medium",
    language: str = "en",
    needs_expert: bool = False,
    growth_stage: str | None = "Vegetative",
) -> tuple[User, Diagnosis]:
    user = User(
        firebase_uid=firebase_uid,
        email=f"{firebase_uid}@example.com",
        role="farmer",
        language=language,
    )
    db.add(user)
    db.flush()

    diag = Diagnosis(
        user_id=user.id,
        crop=crop,
        category=category,
        condition_name=condition_name,
        confidence=confidence,
        severity=severity,
        language=language,
        needs_expert=needs_expert,
        result_json={
            "category": category,
            "condition_name": condition_name,
            "affected_crop": crop,
            "confidence": confidence,
            "severity": severity,
            "chemical_active_ingredients": ["Mancozeb"],
            "request_context": {"growth_stage": growth_stage},
        },
    )
    db.add(diag)
    db.commit()
    db.refresh(user)
    db.refresh(diag)
    return user, diag


def _mock_auth(monkeypatch: Any, token_map: dict[str, str]) -> None:
    monkeypatch.setattr(
        "_app.dependencies.auth.verify_firebase_token",
        lambda token, _settings: {
            "uid": token_map[token],
            "email": f"{token_map[token]}@example.com",
            "email_verified": True,
            "firebase": {"sign_in_provider": "google.com"},
        },
    )


def test_exact_matching_excludes_rejected_and_marks_pending_demo_honestly(
    treatment_db: sessionmaker[Session], monkeypatch: Any
) -> None:
    with treatment_db() as db:
        _, diag = _create_user_and_diagnosis(db, firebase_uid="uid-owner")

        knowledge = db.query(TreatmentKnowledge).filter_by(condition_key="tomato_early_blight").one()
        # Rejected record must never appear
        db.add(
            TreatmentRecord(
                knowledge_id=knowledge.id,
                condition_key="tomato_early_blight",
                condition_name="Early Blight",
                affected_crops=["Tomato"],
                treatment_type="organic",
                title="Unsafe Rejected Mixture",
                description="Should be filtered out.",
                instructions=["Do not show"],
                precautions=[],
                applicable_growth_stages=[],
                source_name="Rejected Test",
                source_type="educational_demo",
                language="en",
                verification_status="rejected",
                is_demo=True,
            )
        )
        # Unverified chemical_guidance row must not appear in Phase 6 chemical_guidance
        db.add(
            TreatmentRecord(
                knowledge_id=knowledge.id,
                condition_key="tomato_early_blight",
                condition_name="Early Blight",
                affected_crops=["Tomato"],
                treatment_type="chemical_guidance",
                title="Unverified Chemical Row",
                description="Should not be emitted without verified label.",
                instructions=["Withheld"],
                precautions=[],
                applicable_growth_stages=[],
                source_name="Test",
                source_type="educational_demo",
                language="en",
                verification_status="pending_review",
                is_demo=True,
            )
        )
        db.commit()
        diag_id = diag.id

    _mock_auth(monkeypatch, {"tok-owner": "uid-owner"})
    resp = client.get(
        f"/api/v1/treatments/recommendations/{diag_id}",
        headers={"Authorization": "Bearer tok-owner"},
    )
    assert resp.status_code == 200

    parsed = TreatmentRecommendationResponse.model_validate(resp.json())
    assert parsed.crop == "Tomato"
    assert parsed.condition == "Early Blight"
    assert parsed.data_status == "demo"
    assert parsed.recommendations.chemical_guidance == []
    assert "verified product-label information" in parsed.chemical_safety_notice

    organic_titles = [r.title for r in parsed.recommendations.organic]
    assert "Unsafe Rejected Mixture" not in organic_titles
    assert len(parsed.recommendations.cultural) >= 1
    assert all(r.verification_status == "pending_review" for r in parsed.recommendations.cultural)


def test_unmatched_condition_returns_empty_recommendations(
    treatment_db: sessionmaker[Session], monkeypatch: Any
) -> None:
    with treatment_db() as db:
        _, diag = _create_user_and_diagnosis(
            db,
            firebase_uid="uid-unmatched",
            crop="Cumin",
            condition_name="Rare Unknown Blight",
        )
        diag_id = diag.id

    _mock_auth(monkeypatch, {"tok-u": "uid-unmatched"})
    resp = client.get(
        f"/api/v1/treatments/recommendations/{diag_id}",
        headers={"Authorization": "Bearer tok-u"},
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["data_status"] == "none"
    assert body["recommendations"]["organic"] == []
    assert body["recommendations"]["cultural"] == []
    assert body["empty_reason"] is not None


def test_language_fallback_from_raj_to_hi_when_raj_missing(
    treatment_db: sessionmaker[Session], monkeypatch: Any
) -> None:
    # wheat_yellow_rust has 'en' and 'hi' records, no 'raj'
    with treatment_db() as db:
        _, diag = _create_user_and_diagnosis(
            db,
            firebase_uid="uid-raj",
            crop="Wheat",
            condition_name="Yellow Rust",
            language="raj",
        )
        diag_id = diag.id

    _mock_auth(monkeypatch, {"tok-raj": "uid-raj"})
    resp = client.get(
        f"/api/v1/treatments/recommendations/{diag_id}?language=raj",
        headers={"Authorization": "Bearer tok-raj"},
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["requested_language"] == "raj"
    assert body["resolved_language"] == "hi"
    assert body["fallback_language_used"] is True
    assert len(body["recommendations"]["cultural"]) >= 1


def test_low_confidence_and_unclear_restrictions(
    treatment_db: sessionmaker[Session], monkeypatch: Any
) -> None:
    with treatment_db() as db:
        _, low_diag = _create_user_and_diagnosis(
            db,
            firebase_uid="uid-low",
            crop="Tomato",
            condition_name="Early Blight",
            confidence=0.45,
        )
        _, unclear_diag = _create_user_and_diagnosis(
            db,
            firebase_uid="uid-unclear",
            crop="Tomato",
            condition_name="Early Blight",
            category="unclear",
            confidence=0.80,
            needs_expert=True,
        )
        low_id = low_diag.id
        unclear_id = unclear_diag.id

    _mock_auth(monkeypatch, {"tok-low": "uid-low", "tok-unclear": "uid-unclear"})

    low_resp = client.get(
        f"/api/v1/treatments/recommendations/{low_id}",
        headers={"Authorization": "Bearer tok-low"},
    )
    assert low_resp.status_code == 200
    assert low_resp.json()["preliminary_only"] is True
    assert low_resp.json()["expert_review_required"] is True

    unclear_resp = client.get(
        f"/api/v1/treatments/recommendations/{unclear_id}",
        headers={"Authorization": "Bearer tok-unclear"},
    )
    assert unclear_resp.status_code == 200
    unclear_body = unclear_resp.json()
    assert unclear_body["data_status"] == "none"
    assert unclear_body["recommendations"]["organic"] == []
    assert unclear_body["recommendations"]["cultural"] == []
    assert unclear_body["expert_review_required"] is True


def test_diagnosis_ownership_and_guest_preview_endpoints(
    treatment_db: sessionmaker[Session], monkeypatch: Any
) -> None:
    with treatment_db() as db:
        _, owner_diag = _create_user_and_diagnosis(db, firebase_uid="uid-a")
        _create_user_and_diagnosis(db, firebase_uid="uid-b")
        owner_diag_id = owner_diag.id

    _mock_auth(monkeypatch, {"tok-b": "uid-b"})

    # Cross-user access blocked with 404
    cross = client.get(
        f"/api/v1/treatments/recommendations/{owner_diag_id}",
        headers={"Authorization": "Bearer tok-b"},
    )
    assert cross.status_code == 404

    # Unauthenticated access to saved diagnosis blocked with 401
    unauth = client.get(f"/api/v1/treatments/recommendations/{owner_diag_id}")
    assert unauth.status_code == 401

    # Guest preview endpoint returns stateless matches
    guest_preview = client.post(
        "/api/v1/treatments/recommendations/preview",
        json={
            "crop_name": "Mustard",
            "category": "pest",
            "condition_name": "Mustard Aphid",
            "confidence": 0.78,
            "severity": "medium",
            "needs_expert_referral": False,
            "language": "en",
        },
    )
    assert guest_preview.status_code == 200
    assert guest_preview.json()["diagnosis_id"] is None
    assert len(guest_preview.json()["recommendations"]["organic"]) >= 1

    # Conditions summary endpoint lists curated entries
    conds = client.get("/api/v1/treatments/conditions")
    assert conds.status_code == 200
    assert len(conds.json()) == 3
