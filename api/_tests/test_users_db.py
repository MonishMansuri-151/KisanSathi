"""Tests for Phase 3 SQLAlchemy models, relationships, user sync, and profile APIs."""

from collections.abc import Generator
from decimal import Decimal
from pathlib import Path
from typing import Any

from fastapi import Depends
from fastapi.testclient import TestClient
import pytest
from sqlalchemy import create_engine, event, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, sessionmaker

from api.index import app
from _app.core.config import Settings, get_settings
from _app.core.security import UserRole
from _app.database.base import Base
from _app.dependencies.auth import require_roles
from _app.dependencies.database import get_db
from _app.models import (
    AuditLog,
    Diagnosis,
    Listing,
    Product,
    Review,
    Seller,
    TreatmentKnowledge,
    User,
)
from _app.repositories.user_repository import UserRepository

client = TestClient(app, raise_server_exceptions=False)


@pytest.fixture()
def test_db(tmp_path: Path) -> Generator[sessionmaker[Session], None, None]:
    db_file = tmp_path / "phase3_test.db"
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
    try:
        yield TestingSession
    finally:
        app.dependency_overrides.clear()
        engine.dispose()


def _mock_tokens(monkeypatch: Any, token_map: dict[str, dict[str, Any]]) -> None:
    def fake_verify(id_token: str, _settings: Settings) -> dict[str, Any]:
        if id_token not in token_map:
            raise AssertionError(f"Unexpected token: {id_token}")
        return token_map[id_token]

    monkeypatch.setattr("_app.dependencies.auth.verify_firebase_token", fake_verify)


def test_models_and_relationships_persist_cleanly(
    test_db: sessionmaker[Session],
) -> None:
    with test_db() as db:
        farmer = User(
            firebase_uid="uid-farmer-1",
            email="farmer@example.com",
            display_name="Ramesh",
            role="farmer",
            language="hi",
        )
        seller_user = User(
            firebase_uid="uid-seller-1",
            phone="+919876543210",
            display_name="Agro Kendra",
            role="seller",
            language="en",
        )
        db.add_all([farmer, seller_user])
        db.flush()

        diagnosis = Diagnosis(
            user_id=farmer.id,
            crop="Tomato",
            category="Fungal",
            condition_name="Early Blight",
            confidence=0.91,
            severity="moderate",
            result_json={"summary": "Lesions detected"},
            language="hi",
            needs_expert=False,
        )
        knowledge = TreatmentKnowledge(
            condition_key="tomato_early_blight",
            crops=["Tomato"],
            category="Fungal",
            organic_json={"steps": ["Neem oil spray"]},
            preventive_json={"steps": ["Avoid overhead watering"]},
            chemical_active_ingredients_json=[{"ingredient": "Mancozeb"}],
            translations_json={"hi": {"title": "अगेती झुलसा"}},
        )
        product = Product(
            name="Demo Neem Formulation",
            product_type="organic",
            active_ingredient="Azadirachtin",
            formulation="EC",
            target_conditions=["tomato_early_blight"],
            compatible_crops=["Tomato"],
            label_dosage="3 ml per litre of water",
            is_demo=True,
        )
        seller = Seller(
            user_id=seller_user.id,
            business_name="Jaipur Agro Store",
            region="Jaipur",
            contact="+919876543210",
            verification_status="verified",
        )
        db.add_all([diagnosis, knowledge, product, seller])
        db.flush()

        listing = Listing(
            product_id=product.id,
            seller_id=seller.id,
            price=Decimal("240.00"),
            pack_size="250",
            unit="ml",
            stock_status="in_stock",
        )
        review_one = Review(
            user_id=farmer.id,
            seller_id=seller.id,
            rating=5,
            review_text="Timely support.",
        )
        review_two = Review(
            user_id=farmer.id,
            seller_id=seller.id,
            rating=4,
            review_text="Good packaging.",
        )
        audit = AuditLog(
            actor_user_id=farmer.id,
            action="test.seed",
            resource_type="diagnosis",
            resource_id=diagnosis.id,
            metadata_json={"source": "unit_test"},
        )
        db.add_all([listing, review_one, review_two, audit])
        db.commit()

        loaded_farmer = db.scalar(select(User).where(User.id == farmer.id))
        assert loaded_farmer is not None
        assert len(loaded_farmer.diagnoses) == 1
        assert len(loaded_farmer.reviews) == 2

        loaded_seller = db.scalar(select(Seller).where(Seller.id == seller.id))
        assert loaded_seller is not None
        assert loaded_seller.user.id == seller_user.id
        assert len(loaded_seller.listings) == 1
        assert len(loaded_seller.reviews) == 2

        loaded_product = db.scalar(select(Product).where(Product.id == product.id))
        assert loaded_product is not None
        assert len(loaded_product.listings) == 1


def test_sync_creates_farmer_once_and_prevents_duplicates(
    test_db: sessionmaker[Session], monkeypatch: Any
) -> None:
    _mock_tokens(
        monkeypatch,
        {
            "tok-farmer-a": {
                "uid": "firebase-farmer-a",
                "email": "a@example.com",
                "email_verified": True,
                "name": "Farmer A",
                "firebase": {"sign_in_provider": "google.com"},
            }
        },
    )

    first = client.post(
        "/api/v1/users/sync",
        headers={"Authorization": "Bearer tok-farmer-a"},
    )
    assert first.status_code == 200
    first_body = first.json()
    assert first_body["created"] is True
    assert first_body["user"]["firebase_uid"] == "firebase-farmer-a"
    assert first_body["user"]["role"] == "farmer"

    second = client.post(
        "/api/v1/users/sync",
        headers={"Authorization": "Bearer tok-farmer-a"},
    )
    assert second.status_code == 200
    second_body = second.json()
    assert second_body["created"] is False
    assert second_body["user"]["id"] == first_body["user"]["id"]

    with test_db() as db:
        all_users = db.scalars(
            select(User).where(User.firebase_uid == "firebase-farmer-a")
        ).all()
        assert len(all_users) == 1


def test_sync_handles_concurrent_integrity_error_cleanly(
    test_db: sessionmaker[Session], monkeypatch: Any
) -> None:
    with test_db() as db:
        existing = User(
            firebase_uid="race-uid",
            email="race@example.com",
            role="farmer",
            language="en",
        )
        db.add(existing)
        db.commit()
        existing_id = existing.id

    with test_db() as db:
        repo = UserRepository(db)
        real_get = repo.get_by_firebase_uid
        calls = {"count": 0}

        def fake_get_by_uid(uid: str) -> User | None:
            calls["count"] += 1
            if calls["count"] == 1:
                return None
            return real_get(uid)

        monkeypatch.setattr(repo, "get_by_firebase_uid", fake_get_by_uid)

        user, created = repo.get_or_create_farmer(
            firebase_uid="race-uid",
            email="race@example.com",
            phone=None,
            display_name="Race User",
        )
        assert created is False
        assert user.id == existing_id


def test_profile_get_and_patch_enforce_security_and_isolation(
    test_db: sessionmaker[Session], monkeypatch: Any
) -> None:
    _mock_tokens(
        monkeypatch,
        {
            "tok-user-1": {
                "uid": "uid-user-1",
                "email": "one@example.com",
                "email_verified": True,
                "phone_number": "+919111111111",
                "name": "User One",
                "firebase": {"sign_in_provider": "phone"},
            },
            "tok-user-2": {
                "uid": "uid-user-2",
                "email": "two@example.com",
                "email_verified": True,
                "name": "User Two",
                "firebase": {"sign_in_provider": "google.com"},
            },
        },
    )

    sync_1 = client.post(
        "/api/v1/users/sync", headers={"Authorization": "Bearer tok-user-1"}
    )
    sync_2 = client.post(
        "/api/v1/users/sync", headers={"Authorization": "Bearer tok-user-2"}
    )
    assert sync_1.status_code == 200 and sync_2.status_code == 200

    # Allowed update
    patch_ok = client.patch(
        "/api/v1/users/me",
        headers={"Authorization": "Bearer tok-user-1"},
        json={
            "display_name": "Kisan One",
            "language": "raj",
            "phone": "+919111111111",
        },
    )
    assert patch_ok.status_code == 200
    assert patch_ok.json()["display_name"] == "Kisan One"
    assert patch_ok.json()["language"] == "raj"
    assert patch_ok.json()["role"] == "farmer"

    # Reject role escalation or forbidden fields
    patch_role = client.patch(
        "/api/v1/users/me",
        headers={"Authorization": "Bearer tok-user-1"},
        json={"role": "admin"},
    )
    assert patch_role.status_code == 422

    patch_uid = client.patch(
        "/api/v1/users/me",
        headers={"Authorization": "Bearer tok-user-1"},
        json={"firebase_uid": "uid-user-2"},
    )
    assert patch_uid.status_code == 422

    # Reject unverified phone update for Google-only user
    patch_unverified_phone = client.patch(
        "/api/v1/users/me",
        headers={"Authorization": "Bearer tok-user-2"},
        json={"phone": "+919999999999"},
    )
    assert patch_unverified_phone.status_code == 403
    assert patch_unverified_phone.json()["error"]["code"] == "PHONE_NOT_VERIFIED"

    # User 2 profile stays untouched and isolated
    get_2 = client.get(
        "/api/v1/users/me", headers={"Authorization": "Bearer tok-user-2"}
    )
    assert get_2.status_code == 200
    assert get_2.json()["firebase_uid"] == "uid-user-2"
    assert get_2.json()["display_name"] == "User Two"


def test_role_based_authorization_foundation_blocks_farmer(
    test_db: sessionmaker[Session], monkeypatch: Any
) -> None:
    @app.get("/api/v1/_test-admin-only")
    def admin_only_route(
        user: User = Depends(require_roles(UserRole.ADMIN)),
    ) -> dict[str, str]:
        return {"uid": user.firebase_uid}

    _mock_tokens(
        monkeypatch,
        {
            "tok-farmer": {
                "uid": "uid-farmer-only",
                "email": "farmer@example.com",
                "email_verified": True,
                "firebase": {"sign_in_provider": "google.com"},
            }
        },
    )

    denied = client.get(
        "/api/v1/_test-admin-only",
        headers={"Authorization": "Bearer tok-farmer"},
    )
    assert denied.status_code == 403
    assert denied.json()["error"]["code"] == "FORBIDDEN"


def test_guest_without_token_cannot_sync_or_read_profile() -> None:
    assert client.post("/api/v1/users/sync").status_code == 401
    assert client.get("/api/v1/users/me").status_code == 401
    assert (
        client.patch("/api/v1/users/me", json={"display_name": "Guest"}).status_code
        == 401
    )
