"""Idempotent seed script for clearly-labelled DEMO marketplace entries.

IMPORTANT:
- All seeded sellers, products, and listings are marked `is_demo=True`.
- Never invents real commercial brands, registration numbers, purchase URLs,
  or verified chemical pesticide dosages.
"""

from decimal import Decimal
from pathlib import Path
import sys

from sqlalchemy import select
from sqlalchemy.orm import Session

API_DIR = Path(__file__).resolve().parents[2]
if str(API_DIR) not in sys.path:
    sys.path.insert(0, str(API_DIR))

from _app.database.base import utc_now  # noqa: E402
from _app.database.session import get_session_factory  # noqa: E402
from _app.models.listing import Listing  # noqa: E402
from _app.models.product import Product  # noqa: E402
from _app.models.seller import Seller  # noqa: E402
from _app.models.user import User  # noqa: E402


def seed_demo_marketplace(db: Session) -> dict[str, int]:
    """Seed clearly labelled DEMO products and demo seller idempotently."""
    demo_user = db.scalar(
        select(User).where(User.firebase_uid == "demo-marketplace-seller-uid")
    )
    if demo_user is None:
        demo_user = User(
            firebase_uid="demo-marketplace-seller-uid",
            display_name="DEMO Agro Kendra",
            role="seller",
            language="en",
            is_active=True,
        )
        db.add(demo_user)
        db.flush()

    demo_seller = db.scalar(select(Seller).where(Seller.user_id == demo_user.id))
    if demo_seller is None:
        demo_seller = Seller(
            user_id=demo_user.id,
            business_name="DEMO Jaipur Krishi Store (Sample)",
            region="Jaipur, Rajasthan",
            contact="Demo contact only",
            business_address="Sample Market Yard, Jaipur (DEMO)",
            seller_license_reference=None,
            verification_status="verified",
            verification_source="Local DEMO Seed Fixture (Not a Commercial Seller)",
            verified_at=utc_now(),
            is_demo=True,
        )
        db.add(demo_seller)
        db.flush()

    demo_catalog = [
        {
            "name": "DEMO Neem Cake Soil Amendment",
            "brand": "DEMO Organic Sample",
            "description": "Sample organic soil conditioning entry for marketplace UI demonstration.",
            "product_type": "organic",
            "category": "organic_inputs",
            "usage_type": "organic",
            "active_ingredients": ["Azadirachtin (Natural Neem Kernel)"],
            "formulation": "Granular",
            "compatible_crops": ["Tomato", "Wheat", "Mustard", "Cotton", "Gram (Chana)", "Onion"],
            "target_conditions": ["Early Blight", "Mustard Aphid", "Soil Nutrient Deficiency", "Root Rot", "Wilt"],
            "price": Decimal("280.00"),
            "pack_size": "5",
            "unit": "kg",
            "image_url": "/products/neem-cake.svg",
        },
        {
            "name": "DEMO Trichoderma Bio-Agent",
            "brand": "DEMO Bio Sample",
            "description": "Sample biological input entry for marketplace comparison and filtering.",
            "product_type": "biocontrol",
            "category": "bio_pesticides",
            "usage_type": "bio_based",
            "active_ingredients": ["Trichoderma viride"],
            "formulation": "Wettable Powder",
            "compatible_crops": ["Tomato", "Wheat", "Gram (Chana)", "Mustard", "Cumin (Jeera)", "Onion"],
            "target_conditions": ["Early Blight", "Late Blight", "Root Rot", "Wilt", "Fungal Leaf Spot", "Rust", "Yellow Rust", "Leaf Rust", "Powdery Mildew", "Blight"],
            "price": Decimal("195.00"),
            "pack_size": "500",
            "unit": "g",
            "image_url": "/products/trichoderma-bio.svg",
        },
        {
            "name": "DEMO Copper Fungicide Reference",
            "brand": "DEMO Fungicide Sample",
            "description": "Sample fungicide entry without verified official label dosage (safety demonstration).",
            "product_type": "chemical",
            "category": "fungicides",
            "usage_type": "chemical",
            "active_ingredients": ["Copper Oxychloride"],
            "formulation": "WP",
            "compatible_crops": ["Tomato"],
            "target_conditions": ["Early Blight"],
            "price": Decimal("340.00"),
            "pack_size": "500",
            "unit": "g",
            "image_url": "/products/copper-fungicide.svg",
        },
        {
            "name": "DEMO Cold-Pressed Neem Oil Spray",
            "brand": "DEMO Organic Sample",
            "description": "Sample botanical neem oil spray formulation for general pest deterrence guidance.",
            "product_type": "organic",
            "category": "organic_inputs",
            "usage_type": "organic",
            "active_ingredients": ["Azadirachtin 1500 ppm (Neem Seed Oil)"],
            "formulation": "EC",
            "compatible_crops": ["Tomato", "Wheat", "Mustard", "Cotton", "Gram (Chana)", "Onion", "Pearl Millet (Bajra)"],
            "target_conditions": ["Mustard Aphid", "Aphid", "Whitefly", "Thrips", "Powdery Mildew", "Leaf Spot", "Early Blight", "Rust"],
            "price": Decimal("320.00"),
            "pack_size": "1",
            "unit": "L",
            "image_url": "/products/neem-oil.svg",
        },
        {
            "name": "DEMO Enriched Vermicompost Granules",
            "brand": "DEMO Organic Sample",
            "description": "Sample organic manure blend supporting soil moisture retention and root health.",
            "product_type": "organic",
            "category": "organic_inputs",
            "usage_type": "organic",
            "active_ingredients": ["Organic Humus & Earthworm Castings"],
            "formulation": "Granular",
            "compatible_crops": ["Wheat", "Pearl Millet (Bajra)", "Tomato", "Onion", "Mustard", "Cotton"],
            "target_conditions": ["Soil Nutrient Deficiency", "Nutrient Deficiency", "Chlorosis", "Root Weakness"],
            "price": Decimal("240.00"),
            "pack_size": "10",
            "unit": "kg",
            "image_url": "/products/vermicompost.svg",
        },
        {
            "name": "DEMO Zinc & Boron Micronutrient Mix",
            "brand": "DEMO Nutrition Sample",
            "description": "Sample chelated micronutrient formulation for foliar and soil deficiency support.",
            "product_type": "fertilizer",
            "category": "micronutrients",
            "usage_type": "mineral",
            "active_ingredients": ["Chelated Zinc (Zn-EDTA)", "Boron (Soluble)"],
            "formulation": "Water Soluble Powder",
            "compatible_crops": ["Wheat", "Mustard", "Gram (Chana)", "Cumin (Jeera)", "Tomato", "Pearl Millet (Bajra)"],
            "target_conditions": ["Zinc Deficiency", "Boron Deficiency", "Nutrient Deficiency", "Chlorosis"],
            "price": Decimal("295.00"),
            "pack_size": "1",
            "unit": "kg",
            "image_url": "/products/zinc-boron-mix.svg",
        },
        {
            "name": "DEMO Beauveria Bio-Control Powder",
            "brand": "DEMO Bio Sample",
            "description": "Sample entomopathogenic bio-control formulation for sucking pest management.",
            "product_type": "biocontrol",
            "category": "bio_pesticides",
            "usage_type": "bio_based",
            "active_ingredients": ["Beauveria bassiana"],
            "formulation": "Wettable Powder",
            "compatible_crops": ["Cotton", "Mustard", "Gram (Chana)", "Tomato", "Onion"],
            "target_conditions": ["Mustard Aphid", "Aphid", "Pod Borer", "Whitefly", "Thrips", "Pest"],
            "price": Decimal("260.00"),
            "pack_size": "500",
            "unit": "g",
            "image_url": "/products/beauveria-bio.svg",
        },
        {
            "name": "DEMO Seaweed Bio-Stimulant Liquid",
            "brand": "DEMO Growth Sample",
            "description": "Sample seaweed extract formulation for early crop vigor and abiotic stress support.",
            "product_type": "organic",
            "category": "plant_growth_products",
            "usage_type": "organic",
            "active_ingredients": ["Ascophyllum nodosum Extract"],
            "formulation": "Liquid Concentrate",
            "compatible_crops": ["Tomato", "Cumin (Jeera)", "Wheat", "Cotton"],
            "target_conditions": ["Heat Stress", "Early Growth Support"],
            "price": Decimal("310.00"),
            "pack_size": "500",
            "unit": "ml",
            "image_url": "/products/seaweed-extract.svg",
        },
    ]

    created_products = 0
    updated_images = 0
    created_listings = 0

    for item in demo_catalog:
        product = db.scalar(select(Product).where(Product.name == item["name"]))
        if product is None:
            product = Product(
                name=item["name"],
                brand=item["brand"],
                description=item["description"],
                product_type=item["product_type"],
                category=item["category"],
                usage_type=item["usage_type"],
                active_ingredient=item["active_ingredients"][0],
                active_ingredients=item["active_ingredients"],
                formulation=item["formulation"],
                compatible_crops=item["compatible_crops"],
                target_conditions=item["target_conditions"],
                label_dosage="",
                image_url=item["image_url"],
                label_verified=False,
                approval_status="approved",
                is_demo=True,
            )
            db.add(product)
            db.flush()
            created_products += 1
        elif product is not None:
            if not product.image_url and item.get("image_url"):
                product.image_url = item["image_url"]
                updated_images += 1
            if product.is_demo:
                product.compatible_crops = item["compatible_crops"]
                product.target_conditions = item["target_conditions"]

        existing_listing = db.scalar(
            select(Listing).where(
                Listing.product_id == product.id,
                Listing.seller_id == demo_seller.id,
            )
        )
        if existing_listing is None:
            db.add(
                Listing(
                    product_id=product.id,
                    seller_id=demo_seller.id,
                    price=item["price"],
                    currency="INR",
                    pack_size=item["pack_size"],
                    unit=item["unit"],
                    stock_status="unknown",
                    purchase_url=None,
                    listing_status="approved",
                    last_verified_at=utc_now(),
                    is_demo=True,
                )
            )
            created_listings += 1

    db.commit()
    return {
        "created_products": created_products,
        "updated_images": updated_images,
        "created_listings": created_listings,
    }


def main() -> None:
    session_factory = get_session_factory()
    with session_factory() as db:
        summary = seed_demo_marketplace(db)
        print(f"Marketplace demo seed complete: {summary}")


if __name__ == "__main__":
    main()
