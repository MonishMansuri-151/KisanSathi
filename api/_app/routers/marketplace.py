"""Public marketplace catalogue, comparison, and diagnosis recommendation endpoints."""

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from _app.core.exceptions import AppError
from _app.core.marketplace import ProductCategory
from _app.dependencies.auth import get_current_db_user
from _app.dependencies.database import get_db
from _app.models.user import User
from _app.repositories.diagnosis_repository import DiagnosisRepository
from _app.schemas.marketplace import (
    GuestMarketplacePreviewRequest,
    MarketplaceCompareRequest,
    MarketplaceCompareResponse,
    MarketplaceProductDetailResponse,
    MarketplaceProductListResponse,
    MarketplaceRecommendationResponse,
    MarketplaceSortOption,
)
from _app.services.marketplace_service import MarketplaceService

router = APIRouter(prefix="/marketplace", tags=["marketplace"])


@router.get("/products", response_model=MarketplaceProductListResponse)
def list_marketplace_products(
    search: str | None = Query(default=None, max_length=120),
    category: ProductCategory | None = Query(default=None),
    crop: str | None = Query(default=None, max_length=80),
    condition: str | None = Query(default=None, max_length=120),
    active_ingredient: str | None = Query(default=None, max_length=120),
    seller_id: str | None = Query(default=None, max_length=36),
    min_price: float | None = Query(default=None, ge=0),
    max_price: float | None = Query(default=None, ge=0),
    sort: MarketplaceSortOption = Query(default="name_asc"),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=12, ge=1, le=50),
    db: Session = Depends(get_db),
) -> MarketplaceProductListResponse:
    """List approved agricultural products with server-side filtering, sorting, and pagination."""
    return MarketplaceService(db).list_products(
        search=search,
        category=category.value if category else None,
        crop=crop,
        condition=condition,
        active_ingredient=active_ingredient,
        seller_id=seller_id,
        min_price=min_price,
        max_price=max_price,
        sort=sort,
        page=page,
        page_size=page_size,
    )


@router.get("/products/{product_id}", response_model=MarketplaceProductDetailResponse)
def get_marketplace_product_detail(
    product_id: str,
    db: Session = Depends(get_db),
) -> MarketplaceProductDetailResponse:
    """Return product details, eligible verified seller listings, and verified label safety info."""
    return MarketplaceService(db).get_product_detail(product_id)


@router.post("/compare", response_model=MarketplaceCompareResponse)
def compare_marketplace_products(
    payload: MarketplaceCompareRequest,
    db: Session = Depends(get_db),
) -> MarketplaceCompareResponse:
    """Compare up to 3 eligible approved products side by side."""
    return MarketplaceService(db).compare_products(payload.product_ids)


@router.get(
    "/recommendations/{diagnosis_id}",
    response_model=MarketplaceRecommendationResponse,
)
def get_marketplace_recommendations(
    diagnosis_id: str,
    current_user: User = Depends(get_current_db_user),
    db: Session = Depends(get_db),
) -> MarketplaceRecommendationResponse:
    """Recommend eligible marketplace products for an authenticated user's diagnosis."""
    diagnosis = DiagnosisRepository(db).get_by_id_for_user(
        diagnosis_id=diagnosis_id,
        user_id=current_user.id,
    )
    if diagnosis is None:
        raise AppError(
            code="DIAGNOSIS_NOT_FOUND",
            message="Diagnosis record was not found.",
            status_code=404,
        )
    return MarketplaceService(db).recommend_for_saved_diagnosis(diagnosis)


@router.post(
    "/recommendations/preview",
    response_model=MarketplaceRecommendationResponse,
)
def preview_marketplace_recommendations_for_guest(
    payload: GuestMarketplacePreviewRequest,
    db: Session = Depends(get_db),
) -> MarketplaceRecommendationResponse:
    """Stateless marketplace product matching for temporary guest diagnosis reports."""
    return MarketplaceService(db).recommend_for_guest_preview(payload)
