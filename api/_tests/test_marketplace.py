"""Tests for Phase 7 Smart Agri Marketplace, label verification, seller rules, and admin RBAC."""

from collections.abc import Generator
from decimal import Decimal
from pathlib import Path
from typing import Any

from fastapi.testclient import TestClient
import pytest
from sqlalchemy import create_engine, event
from sqlalchemy.orm import Session, sessionmaker

from api.index import app
from _app.core.config import Settings, get_settings
from _app.core.marketplace import UNVERIFIED_LABEL_NOTICE
from _app.database.base import Base, utc_now
from _app.dependencies.database import get_db
from _app.models import Diagnosis, Listing, Product, ProductLabel, Review, Seller, User

client = TestClient(app, raise_server_exceptions=False)


@pytest.fixture()
def market_db(tmp_path: Path) -> Generator[sessionmaker[Session], None, None]:
    db_file = tmp_path / "phase7_test.db"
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


def _seed_marketplace_fixture(db: Session) -> dict[str, str]:
    admin = User(firebase_uid="uid-admin", role="admin", language="en")
    farmer = User(firebase_uid="uid-farmer", role="farmer", language="en")
    verified_seller_user = User(firebase_uid="uid-verified-seller", role="seller", language="en")
    pending_seller_user = User(firebase_uid="uid-pending-seller", role="farmer", language="en")
    db.add_all([admin, farmer, verified_seller_user, pending_seller_user])
    db.flush()

    verified_seller = Seller(
        user_id=verified_seller_user.id,
        business_name="Verified Jaipur Agro",
        region="Jaipur",
        contact="9990001111",
        seller_license_reference="RJ-PEST-LIC-101",
        verification_status="verified",
        verified_by=admin.id,
        verified_at=utc_now(),
        is_demo=False,
    )
    pending_seller = Seller(
        user_id=pending_seller_user.id,
        business_name="Pending Unverified Store",
        region="Sikar",
        contact="9990002222",
        verification_status="pending",
        is_demo=False,
    )
    db.add_all([verified_seller, pending_seller])
    db.flush()

    # Approved review vs pending review
    db.add_all(
        [
            Review(
                user_id=farmer.id,
                seller_id=verified_seller.id,
                rating=5,
                review_text="Reliable store",
                moderation_status="approved",
            ),
            Review(
                user_id=farmer.id,
                seller_id=verified_seller.id,
                rating=1,
                review_text="Spam unapproved",
                moderation_status="pending",
            ),
        ]
    )

    p_fungicide = Product(
        name="Copper Oxychloride 50% WP",
        brand="TestAgri",
        description="Fungicide for early blight.",
        product_type="chemical",
        category="fungicides",
        usage_type="chemical",
        active_ingredients=["Copper Oxychloride"],
        formulation="50% WP",
        compatible_crops=["Tomato"],
        target_conditions=["Early Blight"],
        label_dosage="",
        label_verified=True,
        approval_status="approved",
        is_demo=False,
    )
    p_organic = Product(
        name="Neem Kernel Cake",
        brand="OrganicInput",
        description="Organic soil input.",
        product_type="organic",
        category="organic_inputs",
        usage_type="organic",
        active_ingredients=["Azadirachtin"],
        formulation="Granular",
        compatible_crops=["Tomato", "Wheat"],
        target_conditions=["Early Blight"],
        label_dosage="",
        label_verified=False,
        approval_status="approved",
        is_demo=False,
    )
    p_unapproved_chem = Product(
        name="Unverified Label Chemical",
        brand="NoLabel",
        description="Chemical without verified label.",
        product_type="chemical",
        category="insecticides",
        usage_type="chemical",
        active_ingredients=["Imidacloprid"],
        compatible_crops=["Mustard"],
        target_conditions=["Mustard Aphid"],
        label_dosage="",
        label_verified=False,
        approval_status="approved",
        is_demo=False,
    )
    p_pending = Product(
        name="Hidden Pending Product",
        brand="Hidden",
        description="Should not show publicly.",
        product_type="fertilizer",
        category="fertilizers",
        usage_type="nutrient",
        active_ingredients=["NPK"],
        compatible_crops=["Wheat"],
        target_conditions=[],
        label_dosage="",
        label_verified=False,
        approval_status="pending",
        is_demo=False,
    )
    db.add_all([p_fungicide, p_organic, p_unapproved_chem, p_pending])
    db.flush()

    lbl_verified = ProductLabel(
        product_id=p_fungicide.id,
        approved_crops=["Tomato"],
        target_pests_or_diseases=["Early Blight"],
        active_ingredient="Copper Oxychloride",
        formulation="50% WP",
        approved_dosage="2.5 g per litre of water",
        application_method="Foliar spray",
        pre_harvest_interval="7 days",
        ppe_requirements="Gloves and mask",
        safety_precautions=["Do not spray in high wind"],
        label_source="Official Product Label Ref #123",
        verification_status="verified",
        verified_by=admin.id,
        verified_at=utc_now(),
    )
    lbl_pending = ProductLabel(
        product_id=p_unapproved_chem.id,
        approved_crops=["Mustard"],
        target_pests_or_diseases=["Mustard Aphid"],
        active_ingredient="Imidacloprid",
        approved_dosage="SHOULD NOT APPEAR UNVERIFIED",
        application_method="Foliar spray",
        label_source="Unreviewed draft",
        verification_status="pending_review",
    )
    db.add_all([lbl_verified, lbl_pending])

    lst_verified = Listing(
        product_id=p_fungicide.id,
        seller_id=verified_seller.id,
        price=Decimal("420.00"),
        currency="INR",
        pack_size="500",
        unit="g",
        stock_status="in_stock",
        purchase_url="https://verified-seller.example.com/copper-wp",
        listing_status="approved",
        is_demo=False,
    )
    lst_organic = Listing(
        product_id=p_organic.id,
        seller_id=verified_seller.id,
        price=Decimal("260.00"),
        currency="INR",
        pack_size="5",
        unit="kg",
        stock_status="in_stock",
        purchase_url=None,
        listing_status="approved",
        is_demo=False,
    )
    lst_from_unverified_seller = Listing(
        product_id=p_unapproved_chem.id,
        seller_id=pending_seller.id,
        price=Decimal("150.00"),
        currency="INR",
        pack_size="100",
        unit="ml",
        stock_status="in_stock",
        purchase_url="https://pending.example.com/item",
        listing_status="approved",
        is_demo=False,
    )
    db.add_all([lst_verified, lst_organic, lst_from_unverified_seller])

    diag_high = Diagnosis(
        user_id=farmer.id,
        crop="Tomato",
        category="disease",
        condition_name="Early Blight",
        confidence=0.84,
        severity="medium",
        language="en",
        needs_expert=False,
        result_json={"category": "disease", "condition_name": "Early Blight"},
    )
    diag_low = Diagnosis(
        user_id=farmer.id,
        crop="Tomato",
        category="disease",
        condition_name="Early Blight",
        confidence=0.45,
        severity="medium",
        language="en",
        needs_expert=True,
        result_json={"category": "disease", "condition_name": "Early Blight"},
    )
    diag_unclear = Diagnosis(
        user_id=farmer.id,
        crop="Tomato",
        category="unclear",
        condition_name="Unclear",
        confidence=0.30,
        severity="unknown",
        language="en",
        needs_expert=True,
        result_json={"category": "unclear", "condition_name": "Unclear"},
    )
    db.add_all([diag_high, diag_low, diag_unclear])
    db.commit()

    return {
        "p_fungicide": p_fungicide.id,
        "p_organic": p_organic.id,
        "p_unapproved_chem": p_unapproved_chem.id,
        "p_pending": p_pending.id,
        "verified_seller": verified_seller.id,
        "pending_seller": pending_seller.id,
        "lst_from_unverified_seller": lst_from_unverified_seller.id,
        "lbl_pending": lbl_pending.id,
        "diag_high": diag_high.id,
        "diag_low": diag_low.id,
        "diag_unclear": diag_unclear.id,
    }


def test_marketplace_search_filter_pagination_and_unverified_exclusion(
    market_db: sessionmaker[Session],
) -> None:
    with market_db() as db:
        ids = _seed_marketplace_fixture(db)

    # All approved products (excludes p_pending)
    resp = client.get("/api/v1/marketplace/products?page=1&page_size=2")
    assert resp.status_code == 200
    body = resp.json()
    assert body["total"] == 3
    assert body["total_pages"] == 2
    assert len(body["items"]) == 2
    names_page1 = [item["name"] for item in body["items"]]
    assert "Hidden Pending Product" not in names_page1

    # Filter by category & crop
    filtered = client.get("/api/v1/marketplace/products?category=fungicides&crop=Tomato")
    assert filtered.status_code == 200
    assert filtered.json()["total"] == 1
    assert filtered.json()["items"][0]["id"] == ids["p_fungicide"]
    assert filtered.json()["items"][0]["lowest_price"] == 420.0

    # Unverified seller listing must be excluded on p_unapproved_chem
    detail_unverified = client.get(f"/api/v1/marketplace/products/{ids['p_unapproved_chem']}")
    assert detail_unverified.status_code == 200
    d_body = detail_unverified.json()
    assert d_body["listings"] == []
    assert d_body["verified_labels"] == []
    assert d_body["label_notice"] == UNVERIFIED_LABEL_NOTICE

    # Verified label dosage & approved review count appear on p_fungicide
    detail_verified = client.get(f"/api/v1/marketplace/products/{ids['p_fungicide']}")
    assert detail_verified.status_code == 200
    v_body = detail_verified.json()
    assert len(v_body["verified_labels"]) == 1
    assert v_body["verified_labels"][0]["approved_dosage"] == "2.5 g per litre of water"
    assert v_body["listings"][0]["seller"]["approved_review_count"] == 1
    assert v_body["listings"][0]["seller"]["average_rating"] == 5.0

    # Pending product returns 404 publicly
    assert client.get(f"/api/v1/marketplace/products/{ids['p_pending']}").status_code == 404


def test_product_comparison_enforces_max_three_and_hides_unverified_dosage(
    market_db: sessionmaker[Session],
) -> None:
    with market_db() as db:
        ids = _seed_marketplace_fixture(db)

    too_many = client.post(
        "/api/v1/marketplace/compare",
        json={"product_ids": ["a", "b", "c", "d"]},
    )
    assert too_many.status_code == 422

    ok = client.post(
        "/api/v1/marketplace/compare",
        json={"product_ids": [ids["p_fungicide"], ids["p_organic"], ids["p_unapproved_chem"]]},
    )
    assert ok.status_code == 200
    items = ok.json()["items"]
    assert len(items) == 3
    assert items[0]["approved_dosage"] == "2.5 g per litre of water"
    assert items[1]["approved_dosage"] is None
    assert items[2]["approved_dosage"] is None


def test_diagnosis_recommendations_respect_confidence_and_unclear_restrictions(
    market_db: sessionmaker[Session], monkeypatch: Any
) -> None:
    with market_db() as db:
        ids = _seed_marketplace_fixture(db)

    _mock_auth(monkeypatch, {"tok-farmer": "uid-farmer"})

    # High confidence returns both verified fungicide and organic input
    high_resp = client.get(
        f"/api/v1/marketplace/recommendations/{ids['diag_high']}",
        headers={"Authorization": "Bearer tok-farmer"},
    )
    assert high_resp.status_code == 200
    assert high_resp.json()["chemicals_restricted"] is False
    high_names = {i["name"] for i in high_resp.json()["items"]}
    assert "Copper Oxychloride 50% WP" in high_names
    assert "Neem Kernel Cake" in high_names

    # Low confidence restricts chemical pesticides while keeping eligible organic input
    low_resp = client.get(
        f"/api/v1/marketplace/recommendations/{ids['diag_low']}",
        headers={"Authorization": "Bearer tok-farmer"},
    )
    assert low_resp.status_code == 200
    assert low_resp.json()["chemicals_restricted"] is True
    low_names = {i["name"] for i in low_resp.json()["items"]}
    assert "Copper Oxychloride 50% WP" not in low_names
    assert "Neem Kernel Cake" in low_names

    # Unclear diagnosis withholds all recommendations
    unclear_resp = client.get(
        f"/api/v1/marketplace/recommendations/{ids['diag_unclear']}",
        headers={"Authorization": "Bearer tok-farmer"},
    )
    assert unclear_resp.status_code == 200
    assert unclear_resp.json()["chemicals_restricted"] is True
    assert unclear_resp.json()["items"] == []

    # Guest preview with Hindi/regional disease text still matches crop-compatible organic input safely
    guest_fallback = client.post(
        "/api/v1/marketplace/recommendations/preview",
        json={
            "crop_name": "Tomato",
            "category": "disease",
            "condition_name": "पत्ती धब्बा रोग",
            "confidence": 0.78,
        },
    )
    assert guest_fallback.status_code == 200
    fb_names = {i["name"] for i in guest_fallback.json()["items"]}
    assert "Neem Kernel Cake" in fb_names
    assert "Copper Oxychloride 50% WP" not in fb_names


def test_admin_rbac_seller_verification_listing_url_and_label_approval(
    market_db: sessionmaker[Session], monkeypatch: Any
) -> None:
    with market_db() as db:
        ids = _seed_marketplace_fixture(db)
        # Create a seller owned by admin to test self-verification block
        admin_user = db.query(User).filter_by(firebase_uid="uid-admin").one()
        admin_seller = Seller(
            user_id=admin_user.id,
            business_name="Admin Own Shop",
            region="Jaipur",
            contact="9990003333",
            verification_status="pending",
        )
        db.add(admin_seller)
        db.commit()
        admin_seller_id = admin_seller.id

    _mock_auth(
        monkeypatch,
        {
            "tok-admin": "uid-admin",
            "tok-farmer": "uid-farmer",
            "tok-seller": "uid-verified-seller",
        },
    )

    # Non-admins cannot call admin endpoints
    for tok in ("tok-farmer", "tok-seller"):
        denied = client.patch(
            f"/api/v1/admin/sellers/{ids['pending_seller']}/verify",
            headers={"Authorization": f"Bearer {tok}"},
            json={"verification_status": "verified"},
        )
        assert denied.status_code == 403

    # Admin cannot verify their own seller profile
    self_verify = client.patch(
        f"/api/v1/admin/sellers/{admin_seller_id}/verify",
        headers={"Authorization": "Bearer tok-admin"},
        json={"verification_status": "verified"},
    )
    assert self_verify.status_code == 403
    assert self_verify.json()["error"]["code"] == "SELF_VERIFICATION_FORBIDDEN"

    # Invalid HTTP (non-HTTPS) external purchase URL rejected
    bad_url = client.patch(
        f"/api/v1/admin/listings/{ids['lst_from_unverified_seller']}/review",
        headers={"Authorization": "Bearer tok-admin"},
        json={
            "listing_status": "approved",
            "purchase_url": "http://insecure.example.com/buy",
        },
    )
    assert bad_url.status_code == 422

    # Pesticide listing requires seller licence before approval even after seller verified
    client.patch(
        f"/api/v1/admin/sellers/{ids['pending_seller']}/verify",
        headers={"Authorization": "Bearer tok-admin"},
        json={"verification_status": "verified"},
    )
    no_license = client.patch(
        f"/api/v1/admin/listings/{ids['lst_from_unverified_seller']}/review",
        headers={"Authorization": "Bearer tok-admin"},
        json={"listing_status": "approved"},
    )
    assert no_license.status_code == 400
    assert no_license.json()["error"]["code"] == "SELLER_LICENSE_REQUIRED"

    # Admin verifies label -> parent product becomes label_verified=True
    verify_lbl = client.patch(
        f"/api/v1/admin/labels/{ids['lbl_pending']}/verify",
        headers={"Authorization": "Bearer tok-admin"},
        json={"verification_status": "verified"},
    )
    assert verify_lbl.status_code == 200
    detail_after = client.get(f"/api/v1/marketplace/products/{ids['p_unapproved_chem']}")
    assert detail_after.json()["label_verified"] is True
    assert len(detail_after.json()["verified_labels"]) == 1
