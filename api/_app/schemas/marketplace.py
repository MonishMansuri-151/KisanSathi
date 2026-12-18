"""Pydantic schemas for Smart Agri Marketplace, verified labels, comparison, and admin workflows."""

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field, field_validator

from _app.core.marketplace import (
    ApprovalStatus,
    LabelVerificationStatus,
    ProductCategory,
    SellerVerificationStatus,
    is_valid_https_url,
)

MarketplaceSortOption = Literal["name_asc", "name_desc", "price_asc", "price_desc", "newest"]


class CategoryInfo(BaseModel):
    key: str
    label: str


class MarketplaceSellerPublic(BaseModel):
    id: str
    business_name: str
    region: str
    contact: str
    verification_status: str
    verified_at: datetime | None = None
    is_demo: bool
    approved_review_count: int = 0
    average_rating: float | None = None


class MarketplaceListingPublic(BaseModel):
    id: str
    price: float
    currency: str
    pack_size: str
    unit: str
    stock_status: str
    purchase_url: str | None = None
    listing_status: str
    last_verified_at: datetime | None = None
    is_demo: bool
    seller: MarketplaceSellerPublic


class VerifiedProductLabelPublic(BaseModel):
    id: str
    approved_crops: list[str]
    target_pests_or_diseases: list[str]
    active_ingredient: str
    formulation: str | None = None
    approved_dosage: str
    application_method: str
    water_volume_or_basis: str | None = None
    pre_harvest_interval: str | None = None
    re_entry_period: str | None = None
    ppe_requirements: str | None = None
    safety_precautions: list[str]
    toxicity_information: str | None = None
    antidote_information: str | None = None
    label_source: str
    label_document_reference: str | None = None
    verification_status: str
    verified_at: datetime | None = None


class MarketplaceProductSummary(BaseModel):
    id: str
    name: str
    brand: str | None = None
    description: str | None = None
    category: str
    category_label: str
    usage_type: str
    active_ingredients: list[str]
    supported_crops: list[str]
    target_conditions: list[str]
    image_url: str | None = None
    label_verified: bool
    is_demo: bool
    lowest_price: float | None = None
    currency: str | None = None
    stock_status: str | None = None
    primary_seller_name: str | None = None
    primary_seller_verification_status: str | None = None
    listing_count: int = 0


class MarketplaceProductListResponse(BaseModel):
    items: list[MarketplaceProductSummary]
    total: int
    page: int
    page_size: int
    total_pages: int
    categories: list[CategoryInfo]


class MarketplaceProductDetailResponse(BaseModel):
    id: str
    name: str
    brand: str | None = None
    description: str | None = None
    category: str
    category_label: str
    usage_type: str
    active_ingredients: list[str]
    formulation: str | None = None
    supported_crops: list[str]
    target_conditions: list[str]
    registration_reference: str | None = None
    image_url: str | None = None
    label_document_url: str | None = None
    label_verified: bool
    is_demo: bool
    listings: list[MarketplaceListingPublic]
    verified_labels: list[VerifiedProductLabelPublic]
    label_notice: str | None = None


class MarketplaceCompareRequest(BaseModel):
    product_ids: list[str] = Field(min_length=1, max_length=3)

    @field_validator("product_ids")
    @classmethod
    def validate_unique_ids(cls, value: list[str]) -> list[str]:
        cleaned = [item.strip() for item in value if item.strip()]
        if not cleaned:
            raise ValueError("Provide at least 1 product ID to compare.")
        if len(cleaned) > 3:
            raise ValueError("You can compare a maximum of 3 products.")
        # Preserve order while deduplicating
        deduped = list(dict.fromkeys(cleaned))
        return deduped


class MarketplaceCompareItem(BaseModel):
    id: str
    name: str
    brand: str | None = None
    category: str
    category_label: str
    usage_type: str
    active_ingredients: list[str]
    formulation: str | None = None
    supported_crops: list[str]
    target_conditions: list[str]
    lowest_price: float | None = None
    currency: str | None = None
    stock_status: str | None = None
    seller_name: str | None = None
    seller_verification_status: str | None = None
    purchase_url: str | None = None
    label_verified: bool
    approved_dosage: str | None = None
    pre_harvest_interval: str | None = None
    is_demo: bool


class MarketplaceCompareResponse(BaseModel):
    items: list[MarketplaceCompareItem]


class MarketplaceRecommendationResponse(BaseModel):
    diagnosis_id: str | None = None
    crop: str
    condition: str
    category: str
    confidence: float
    chemicals_restricted: bool = False
    restriction_reason: str | None = None
    disclaimer: str
    items: list[MarketplaceProductSummary]


class GuestMarketplacePreviewRequest(BaseModel):
    crop_name: str = Field(min_length=1, max_length=100)
    category: str = Field(min_length=1, max_length=100)
    condition_name: str = Field(min_length=1, max_length=160)
    confidence: float = Field(ge=0.0, le=1.0)


class AdminSellerVerifyRequest(BaseModel):
    verification_status: SellerVerificationStatus
    seller_license_reference: str | None = Field(default=None, max_length=120)
    verification_source: str | None = Field(default=None, max_length=200)
    verification_notes: str | None = Field(default=None, max_length=500)


class AdminProductReviewRequest(BaseModel):
    approval_status: ApprovalStatus
    category: ProductCategory | None = None
    registration_reference: str | None = Field(default=None, max_length=120)
    label_document_url: str | None = Field(default=None, max_length=500)

    @field_validator("label_document_url")
    @classmethod
    def check_label_doc_url(cls, value: str | None) -> str | None:
        if value is not None and value.strip() and not is_valid_https_url(value):
            raise ValueError("label_document_url must be a valid HTTPS URL.")
        return value.strip() if value else None


class AdminListingReviewRequest(BaseModel):
    listing_status: ApprovalStatus
    purchase_url: str | None = Field(default=None, max_length=500)

    @field_validator("purchase_url")
    @classmethod
    def check_purchase_url(cls, value: str | None) -> str | None:
        if value is not None and value.strip() and not is_valid_https_url(value):
            raise ValueError("purchase_url must be a valid HTTPS URL.")
        return value.strip() if value else None


class AdminLabelVerifyRequest(BaseModel):
    verification_status: LabelVerificationStatus


class AdminActionResponse(BaseModel):
    resource_type: str
    resource_id: str
    status: str
    updated_at: datetime
