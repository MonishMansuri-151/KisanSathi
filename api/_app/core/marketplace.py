"""Centralized marketplace categories, statuses, and URL validation helpers."""

from enum import StrEnum
from urllib.parse import urlparse


class ProductCategory(StrEnum):
    """Canonical agricultural marketplace categories."""

    FUNGICIDES = "fungicides"
    INSECTICIDES = "insecticides"
    HERBICIDES = "herbicides"
    BIO_PESTICIDES = "bio_pesticides"
    ORGANIC_INPUTS = "organic_inputs"
    FERTILIZERS = "fertilizers"
    MICRONUTRIENTS = "micronutrients"
    PLANT_GROWTH_PRODUCTS = "plant_growth_products"
    OTHER_AGRICULTURAL_INPUTS = "other_agricultural_inputs"


CATEGORY_DISPLAY_NAMES: dict[str, str] = {
    ProductCategory.FUNGICIDES.value: "Fungicides",
    ProductCategory.INSECTICIDES.value: "Insecticides",
    ProductCategory.HERBICIDES.value: "Herbicides",
    ProductCategory.BIO_PESTICIDES.value: "Bio-pesticides",
    ProductCategory.ORGANIC_INPUTS.value: "Organic inputs",
    ProductCategory.FERTILIZERS.value: "Fertilizers",
    ProductCategory.MICRONUTRIENTS.value: "Micronutrients",
    ProductCategory.PLANT_GROWTH_PRODUCTS.value: "Plant growth products",
    ProductCategory.OTHER_AGRICULTURAL_INPUTS.value: "Other agricultural inputs",
}

PESTICIDE_CATEGORIES: frozenset[str] = frozenset(
    {
        ProductCategory.FUNGICIDES.value,
        ProductCategory.INSECTICIDES.value,
        ProductCategory.HERBICIDES.value,
    }
)

CHEMICAL_USAGE_TYPES: frozenset[str] = frozenset({"chemical"})


class SellerVerificationStatus(StrEnum):
    PENDING = "pending"
    VERIFIED = "verified"
    REJECTED = "rejected"
    SUSPENDED = "suspended"


class ApprovalStatus(StrEnum):
    PENDING = "pending"
    APPROVED = "approved"
    REJECTED = "rejected"
    SUSPENDED = "suspended"


class LabelVerificationStatus(StrEnum):
    PENDING_REVIEW = "pending_review"
    VERIFIED = "verified"
    REJECTED = "rejected"


class ModerationStatus(StrEnum):
    PENDING = "pending"
    APPROVED = "approved"
    REJECTED = "rejected"


UNVERIFIED_LABEL_NOTICE = (
    "Verified usage instructions are not currently available. Please consult the "
    "official product label and a qualified agricultural expert."
)


def is_valid_https_url(url: str | None) -> bool:
    """Validate external seller URLs strictly: HTTPS scheme and valid host required."""
    if url is None:
        return False
    cleaned = url.strip()
    if not cleaned or any(ch.isspace() for ch in cleaned):
        return False
    parsed = urlparse(cleaned)
    return parsed.scheme.lower() == "https" and bool(parsed.netloc) and "." in parsed.netloc
