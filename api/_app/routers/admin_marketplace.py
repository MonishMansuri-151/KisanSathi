"""Admin-only endpoints for seller, product, listing, and product-label verification."""

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from _app.core.security import UserRole
from _app.dependencies.auth import require_roles
from _app.dependencies.database import get_db
from _app.models.user import User
from _app.schemas.marketplace import (
    AdminActionResponse,
    AdminLabelVerifyRequest,
    AdminListingReviewRequest,
    AdminProductReviewRequest,
    AdminSellerVerifyRequest,
)
from _app.services.marketplace_service import MarketplaceService

router = APIRouter(prefix="/admin", tags=["admin-marketplace"])


@router.patch("/sellers/{seller_id}/verify", response_model=AdminActionResponse)
def verify_seller(
    seller_id: str,
    payload: AdminSellerVerifyRequest,
    admin_user: User = Depends(require_roles(UserRole.ADMIN)),
    db: Session = Depends(get_db),
) -> AdminActionResponse:
    """Admin-only verification or suspension of a seller profile."""
    return MarketplaceService(db).admin_verify_seller(
        admin_user=admin_user,
        seller_id=seller_id,
        payload=payload,
    )


@router.patch("/products/{product_id}/review", response_model=AdminActionResponse)
def review_product(
    product_id: str,
    payload: AdminProductReviewRequest,
    admin_user: User = Depends(require_roles(UserRole.ADMIN)),
    db: Session = Depends(get_db),
) -> AdminActionResponse:
    """Admin-only approval, rejection, or suspension of a marketplace product."""
    return MarketplaceService(db).admin_review_product(
        admin_user=admin_user,
        product_id=product_id,
        payload=payload,
    )


@router.patch("/listings/{listing_id}/review", response_model=AdminActionResponse)
def review_listing(
    listing_id: str,
    payload: AdminListingReviewRequest,
    admin_user: User = Depends(require_roles(UserRole.ADMIN)),
    db: Session = Depends(get_db),
) -> AdminActionResponse:
    """Admin-only approval or suspension of a seller listing."""
    return MarketplaceService(db).admin_review_listing(
        admin_user=admin_user,
        listing_id=listing_id,
        payload=payload,
    )


@router.patch("/labels/{label_id}/verify", response_model=AdminActionResponse)
def verify_product_label(
    label_id: str,
    payload: AdminLabelVerifyRequest,
    admin_user: User = Depends(require_roles(UserRole.ADMIN)),
    db: Session = Depends(get_db),
) -> AdminActionResponse:
    """Admin-only verification of an official pesticide/chemical product label."""
    return MarketplaceService(db).admin_verify_label(
        admin_user=admin_user,
        label_id=label_id,
        payload=payload,
    )
