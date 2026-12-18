"""Business logic for Smart Agri Marketplace, label safety, and admin verification."""

from math import ceil

from sqlalchemy.orm import Session

from _app.core.exceptions import AppError
from _app.core.marketplace import (
    CATEGORY_DISPLAY_NAMES,
    CHEMICAL_USAGE_TYPES,
    PESTICIDE_CATEGORIES,
    UNVERIFIED_LABEL_NOTICE,
    ApprovalStatus,
    LabelVerificationStatus,
    ProductCategory,
    SellerVerificationStatus,
    is_valid_https_url,
)
from _app.core.security import UserRole
from _app.database.base import utc_now
from _app.models.diagnosis import Diagnosis
from _app.models.listing import Listing
from _app.models.product import Product, ProductLabel
from _app.models.seller import Seller
from _app.models.user import User
from _app.repositories.audit_log_repository import AuditLogRepository
from _app.repositories.marketplace_repository import MarketplaceRepository
from _app.schemas.marketplace import (
    AdminActionResponse,
    AdminLabelVerifyRequest,
    AdminListingReviewRequest,
    AdminProductReviewRequest,
    AdminSellerVerifyRequest,
    CategoryInfo,
    GuestMarketplacePreviewRequest,
    MarketplaceCompareItem,
    MarketplaceCompareResponse,
    MarketplaceListingPublic,
    MarketplaceProductDetailResponse,
    MarketplaceProductListResponse,
    MarketplaceProductSummary,
    MarketplaceRecommendationResponse,
    MarketplaceSellerPublic,
    MarketplaceSortOption,
    VerifiedProductLabelPublic,
)
from _app.services.treatment_service import LOW_CONFIDENCE_THRESHOLD, normalize_label


class MarketplaceService:
    """Implements safe marketplace querying, label gating, and admin approvals."""

    def __init__(self, db: Session) -> None:
        self.db = db
        self.repo = MarketplaceRepository(db)
        self.audit_logs = AuditLogRepository(db)

    @staticmethod
    def _eligible_listings(product: Product) -> list[Listing]:
        """Return only approved listings belonging to verified sellers."""
        eligible = [
            lst
            for lst in product.listings
            if lst.listing_status == ApprovalStatus.APPROVED.value
            and lst.seller is not None
            and lst.seller.verification_status == SellerVerificationStatus.VERIFIED.value
        ]
        eligible.sort(key=lambda lst: float(lst.price))
        return eligible

    @staticmethod
    def _verified_labels(product: Product) -> list[ProductLabel]:
        """Return verified label rows only when parent product is also label_verified."""
        if not product.label_verified:
            return []
        return [
            lbl
            for lbl in product.labels
            if lbl.verification_status == LabelVerificationStatus.VERIFIED.value
        ]

    @staticmethod
    def _seller_public(seller: Seller) -> MarketplaceSellerPublic:
        approved_reviews = [
            rev for rev in seller.reviews if rev.moderation_status == "approved"
        ]
        avg_rating = (
            round(sum(r.rating for r in approved_reviews) / len(approved_reviews), 2)
            if approved_reviews
            else None
        )
        return MarketplaceSellerPublic(
            id=seller.id,
            business_name=seller.business_name,
            region=seller.region,
            contact=seller.contact,
            verification_status=seller.verification_status,
            verified_at=seller.verified_at,
            is_demo=seller.is_demo,
            approved_review_count=len(approved_reviews),
            average_rating=avg_rating,
        )

    def _to_listing_public(self, listing: Listing) -> MarketplaceListingPublic:
        safe_url = (
            listing.purchase_url if is_valid_https_url(listing.purchase_url) else None
        )
        return MarketplaceListingPublic(
            id=listing.id,
            price=float(listing.price),
            currency=listing.currency,
            pack_size=listing.pack_size,
            unit=listing.unit,
            stock_status=listing.stock_status,
            purchase_url=safe_url,
            listing_status=listing.listing_status,
            last_verified_at=listing.last_verified_at,
            is_demo=listing.is_demo,
            seller=self._seller_public(listing.seller),
        )

    def _to_product_summary(self, product: Product) -> MarketplaceProductSummary:
        eligible = self._eligible_listings(product)
        primary = eligible[0] if eligible else None
        ingredients = list(product.active_ingredients) or (
            [product.active_ingredient] if product.active_ingredient else []
        )
        return MarketplaceProductSummary(
            id=product.id,
            name=product.name,
            brand=product.brand,
            description=product.description,
            category=product.category,
            category_label=CATEGORY_DISPLAY_NAMES.get(
                product.category, product.category
            ),
            usage_type=product.usage_type,
            active_ingredients=ingredients,
            supported_crops=list(product.compatible_crops),
            target_conditions=list(product.target_conditions),
            image_url=product.image_url,
            label_verified=product.label_verified,
            is_demo=product.is_demo,
            lowest_price=float(primary.price) if primary else None,
            currency=primary.currency if primary else None,
            stock_status=primary.stock_status if primary else None,
            primary_seller_name=primary.seller.business_name if primary else None,
            primary_seller_verification_status=(
                primary.seller.verification_status if primary else None
            ),
            listing_count=len(eligible),
        )

    def list_products(
        self,
        *,
        search: str | None = None,
        category: str | None = None,
        crop: str | None = None,
        condition: str | None = None,
        active_ingredient: str | None = None,
        seller_id: str | None = None,
        min_price: float | None = None,
        max_price: float | None = None,
        sort: MarketplaceSortOption = "name_asc",
        page: int = 1,
        page_size: int = 12,
    ) -> MarketplaceProductListResponse:
        """Filter, sort, and paginate approved products on the server."""
        products = self.repo.list_approved_products()

        norm_search = normalize_label(search)
        norm_crop = normalize_label(crop)
        norm_cond = normalize_label(condition)
        norm_ing = normalize_label(active_ingredient)

        filtered: list[tuple[Product, list[Listing]]] = []
        for product in products:
            if category and product.category != category:
                continue

            eligible = self._eligible_listings(product)

            if seller_id:
                eligible = [lst for lst in eligible if lst.seller_id == seller_id]
                if not eligible:
                    continue

            if min_price is not None or max_price is not None:
                price_matched = [
                    lst
                    for lst in eligible
                    if (min_price is None or float(lst.price) >= min_price)
                    and (max_price is None or float(lst.price) <= max_price)
                ]
                if not price_matched:
                    continue
                eligible = price_matched

            if norm_crop:
                crop_set = {normalize_label(c) for c in product.compatible_crops}
                if norm_crop not in crop_set:
                    continue

            if norm_cond:
                cond_set = {normalize_label(c) for c in product.target_conditions}
                if norm_cond not in cond_set:
                    continue

            ingredients = list(product.active_ingredients) or (
                [product.active_ingredient] if product.active_ingredient else []
            )
            if norm_ing:
                ing_norms = [normalize_label(i) for i in ingredients]
                if not any(norm_ing in i for i in ing_norms):
                    continue

            if norm_search:
                haystack = " ".join(
                    [
                        product.name,
                        product.brand or "",
                        product.description or "",
                        " ".join(ingredients),
                        " ".join(product.compatible_crops),
                        " ".join(product.target_conditions),
                    ]
                )
                if norm_search not in normalize_label(haystack):
                    continue

            filtered.append((product, eligible))

        if sort == "name_asc":
            filtered.sort(key=lambda item: item[0].name.lower())
        elif sort == "name_desc":
            filtered.sort(key=lambda item: item[0].name.lower(), reverse=True)
        elif sort == "price_asc":
            filtered.sort(
                key=lambda item: (
                    0 if item[1] else 1,
                    float(item[1][0].price) if item[1] else float("inf"),
                )
            )
        elif sort == "price_desc":
            filtered.sort(
                key=lambda item: (
                    0 if item[1] else 1,
                    -float(item[1][0].price) if item[1] else 0.0,
                )
            )
        elif sort == "newest":
            filtered.sort(key=lambda item: item[0].created_at, reverse=True)

        total = len(filtered)
        total_pages = max(1, ceil(total / page_size)) if total > 0 else 1
        start = (page - 1) * page_size
        page_slice = filtered[start : start + page_size]

        items = [self._to_product_summary(prod) for prod, _lst in page_slice]
        categories = [
            CategoryInfo(key=key, label=label)
            for key, label in CATEGORY_DISPLAY_NAMES.items()
        ]
        return MarketplaceProductListResponse(
            items=items,
            total=total,
            page=page,
            page_size=page_size,
            total_pages=total_pages,
            categories=categories,
        )

    def get_product_detail(self, product_id: str) -> MarketplaceProductDetailResponse:
        """Return approved product detail with verified seller listings & verified labels only."""
        product = self.repo.get_approved_product_by_id(product_id)
        if product is None:
            raise AppError(
                code="PRODUCT_NOT_FOUND",
                message="Marketplace product was not found.",
                status_code=404,
            )

        eligible = self._eligible_listings(product)
        verified_labels = self._verified_labels(product)
        ingredients = list(product.active_ingredients) or (
            [product.active_ingredient] if product.active_ingredient else []
        )

        return MarketplaceProductDetailResponse(
            id=product.id,
            name=product.name,
            brand=product.brand,
            description=product.description,
            category=product.category,
            category_label=CATEGORY_DISPLAY_NAMES.get(
                product.category, product.category
            ),
            usage_type=product.usage_type,
            active_ingredients=ingredients,
            formulation=product.formulation,
            supported_crops=list(product.compatible_crops),
            target_conditions=list(product.target_conditions),
            registration_reference=product.registration_reference,
            image_url=product.image_url,
            label_document_url=product.label_document_url,
            label_verified=product.label_verified,
            is_demo=product.is_demo,
            listings=[self._to_listing_public(lst) for lst in eligible],
            verified_labels=[
                VerifiedProductLabelPublic(
                    id=lbl.id,
                    approved_crops=list(lbl.approved_crops),
                    target_pests_or_diseases=list(lbl.target_pests_or_diseases),
                    active_ingredient=lbl.active_ingredient,
                    formulation=lbl.formulation,
                    approved_dosage=lbl.approved_dosage,
                    application_method=lbl.application_method,
                    water_volume_or_basis=lbl.water_volume_or_basis,
                    pre_harvest_interval=lbl.pre_harvest_interval,
                    re_entry_period=lbl.re_entry_period,
                    ppe_requirements=lbl.ppe_requirements,
                    safety_precautions=list(lbl.safety_precautions),
                    toxicity_information=lbl.toxicity_information,
                    antidote_information=lbl.antidote_information,
                    label_source=lbl.label_source,
                    label_document_reference=lbl.label_document_reference,
                    verification_status=lbl.verification_status,
                    verified_at=lbl.verified_at,
                )
                for lbl in verified_labels
            ],
            label_notice=None if verified_labels else UNVERIFIED_LABEL_NOTICE,
        )

    def compare_products(self, product_ids: list[str]) -> MarketplaceCompareResponse:
        """Compare up to 3 eligible approved products without fabricating missing attributes."""
        products = self.repo.get_approved_products_by_ids(product_ids)
        by_id = {p.id: p for p in products}
        if len(by_id) != len(product_ids):
            missing = [pid for pid in product_ids if pid not in by_id]
            raise AppError(
                code="PRODUCT_NOT_FOUND",
                message=f"One or more products were not found or not approved: {', '.join(missing)}",
                status_code=404,
            )

        items: list[MarketplaceCompareItem] = []
        for pid in product_ids:
            product = by_id[pid]
            eligible = self._eligible_listings(product)
            primary = eligible[0] if eligible else None
            verified_labels = self._verified_labels(product)
            first_label = verified_labels[0] if verified_labels else None
            ingredients = list(product.active_ingredients) or (
                [product.active_ingredient] if product.active_ingredient else []
            )
            purchase_url = (
                primary.purchase_url
                if primary and is_valid_https_url(primary.purchase_url)
                else None
            )
            items.append(
                MarketplaceCompareItem(
                    id=product.id,
                    name=product.name,
                    brand=product.brand,
                    category=product.category,
                    category_label=CATEGORY_DISPLAY_NAMES.get(
                        product.category, product.category
                    ),
                    usage_type=product.usage_type,
                    active_ingredients=ingredients,
                    formulation=product.formulation,
                    supported_crops=list(product.compatible_crops),
                    target_conditions=list(product.target_conditions),
                    lowest_price=float(primary.price) if primary else None,
                    currency=primary.currency if primary else None,
                    stock_status=primary.stock_status if primary else None,
                    seller_name=primary.seller.business_name if primary else None,
                    seller_verification_status=(
                        primary.seller.verification_status if primary else None
                    ),
                    purchase_url=purchase_url,
                    label_verified=product.label_verified,
                    approved_dosage=first_label.approved_dosage if first_label else None,
                    pre_harvest_interval=(
                        first_label.pre_harvest_interval if first_label else None
                    ),
                    is_demo=product.is_demo,
                )
            )
        return MarketplaceCompareResponse(items=items)

    def recommend_for_saved_diagnosis(
        self, diagnosis: Diagnosis
    ) -> MarketplaceRecommendationResponse:
        return self._match_products_for_diagnosis(
            diagnosis_id=diagnosis.id,
            crop_name=diagnosis.crop,
            category=diagnosis.category,
            condition_name=diagnosis.condition_name,
            confidence=diagnosis.confidence,
        )

    def recommend_for_guest_preview(
        self, payload: GuestMarketplacePreviewRequest
    ) -> MarketplaceRecommendationResponse:
        return self._match_products_for_diagnosis(
            diagnosis_id=None,
            crop_name=payload.crop_name,
            category=payload.category,
            condition_name=payload.condition_name,
            confidence=payload.confidence,
        )

    def _match_products_for_diagnosis(
        self,
        *,
        diagnosis_id: str | None,
        crop_name: str,
        category: str,
        condition_name: str,
        confidence: float,
    ) -> MarketplaceRecommendationResponse:
        norm_category = normalize_label(category)
        norm_crop = normalize_label(crop_name)
        norm_cond = normalize_label(condition_name)

        is_unclear = norm_category == "unclear"
        is_healthy = norm_category == "healthy"
        is_low_conf = confidence < LOW_CONFIDENCE_THRESHOLD
        chemicals_restricted = is_unclear or is_low_conf

        restriction_reason: str | None = None
        if is_unclear:
            restriction_reason = (
                "Diagnosis is unclear. Marketplace product recommendations are withheld "
                "until an agricultural expert confirms the condition."
            )
            return MarketplaceRecommendationResponse(
                diagnosis_id=diagnosis_id,
                crop=crop_name,
                condition=condition_name,
                category=category,
                confidence=confidence,
                chemicals_restricted=True,
                restriction_reason=restriction_reason,
                disclaimer=(
                    "Product matching is informational only and does not replace expert agricultural advice."
                ),
                items=[],
            )

        if is_healthy:
            return MarketplaceRecommendationResponse(
                diagnosis_id=diagnosis_id,
                crop=crop_name,
                condition=condition_name,
                category=category,
                confidence=confidence,
                chemicals_restricted=False,
                restriction_reason="Crop appears healthy; no crop-protection products needed.",
                disclaimer=(
                    "Product matching is informational only and does not replace expert agricultural advice."
                ),
                items=[],
            )

        if is_low_conf:
            restriction_reason = (
                "AI confidence is below 55%. Chemical pesticides are withheld; consult an "
                "agricultural expert before purchasing crop inputs."
            )

        matched: list[MarketplaceProductSummary] = []
        non_chemical_crop_fallbacks: list[MarketplaceProductSummary] = []

        cond_tokens = {tok for tok in norm_cond.split() if len(tok) >= 4}
        category_compatible_non_chem: dict[str, set[str]] = {
            "disease": {"organic_inputs", "bio_pesticides"},
            "pest": {"organic_inputs", "bio_pesticides"},
            "nutrient_deficiency": {
                "micronutrients",
                "fertilizers",
                "organic_inputs",
                "plant_growth_products",
            },
        }

        for product in self.repo.list_approved_products():
            eligible = self._eligible_listings(product)
            if not eligible:
                continue

            is_chemical = (
                product.category in PESTICIDE_CATEGORIES
                or product.usage_type in CHEMICAL_USAGE_TYPES
            )
            if chemicals_restricted and is_chemical:
                continue

            # For chemical pesticides, require verified label before recommending on a diagnosis
            if is_chemical and not self._verified_labels(product):
                continue

            crop_set = {normalize_label(c) for c in product.compatible_crops}
            if norm_crop not in crop_set:
                continue

            cond_set = {normalize_label(c) for c in product.target_conditions}
            condition_hit = (
                bool(norm_cond)
                and (
                    norm_cond in cond_set
                    or any(
                        (
                            len(tc) >= 4
                            and len(norm_cond) >= 4
                            and (tc in norm_cond or norm_cond in tc)
                        )
                        or bool(cond_tokens & {tok for tok in tc.split() if len(tok) >= 4})
                        for tc in cond_set
                    )
                )
            )
            if condition_hit:
                matched.append(self._to_product_summary(product))
            elif not is_chemical:
                allowed_cats = category_compatible_non_chem.get(
                    norm_category, {"organic_inputs", "bio_pesticides"}
                )
                if product.category in allowed_cats:
                    non_chemical_crop_fallbacks.append(self._to_product_summary(product))

        # Include safe crop-compatible organic/bio inputs when condition text differs (e.g. Hindi/regional names)
        if not matched and non_chemical_crop_fallbacks:
            matched.extend(non_chemical_crop_fallbacks)

        return MarketplaceRecommendationResponse(
            diagnosis_id=diagnosis_id,
            crop=crop_name,
            condition=condition_name,
            category=category,
            confidence=confidence,
            chemicals_restricted=chemicals_restricted,
            restriction_reason=restriction_reason,
            disclaimer=(
                "Product matching is informational only and does not replace expert agricultural advice."
            ),
            items=matched,
        )

    # --- Admin Verification Workflows ---

    def admin_verify_seller(
        self,
        *,
        admin_user: User,
        seller_id: str,
        payload: AdminSellerVerifyRequest,
    ) -> AdminActionResponse:
        seller = self.repo.get_seller_by_id(seller_id)
        if seller is None:
            raise AppError("SELLER_NOT_FOUND", "Seller profile was not found.", 404)

        if seller.user_id == admin_user.id:
            raise AppError(
                "SELF_VERIFICATION_FORBIDDEN",
                "Sellers cannot verify or approve their own seller account.",
                403,
            )

        seller.verification_status = payload.verification_status.value
        if payload.seller_license_reference is not None:
            seller.seller_license_reference = payload.seller_license_reference.strip() or None
        if payload.verification_source is not None:
            seller.verification_source = payload.verification_source.strip() or None
        if payload.verification_notes is not None:
            seller.verification_notes = payload.verification_notes.strip() or None

        now = utc_now()
        if payload.verification_status == SellerVerificationStatus.VERIFIED:
            seller.verified_by = admin_user.id
            seller.verified_at = now
            if seller.user and seller.user.role == UserRole.FARMER.value:
                seller.user.role = UserRole.SELLER.value
                self.db.add(seller.user)
        elif payload.verification_status in (
            SellerVerificationStatus.SUSPENDED,
            SellerVerificationStatus.REJECTED,
        ):
            for listing in seller.listings:
                if listing.listing_status == ApprovalStatus.APPROVED.value:
                    listing.listing_status = ApprovalStatus.SUSPENDED.value
                    self.db.add(listing)

        self.db.add(seller)
        self.db.commit()
        self.db.refresh(seller)

        self.audit_logs.create(
            actor_user_id=admin_user.id,
            action=f"admin.seller.{payload.verification_status.value}",
            resource_type="seller",
            resource_id=seller.id,
            metadata_json={"verification_source": seller.verification_source},
        )
        return AdminActionResponse(
            resource_type="seller",
            resource_id=seller.id,
            status=seller.verification_status,
            updated_at=seller.verified_at or now,
        )

    def admin_review_product(
        self,
        *,
        admin_user: User,
        product_id: str,
        payload: AdminProductReviewRequest,
    ) -> AdminActionResponse:
        product = self.repo.get_product_by_id(product_id)
        if product is None:
            raise AppError("PRODUCT_NOT_FOUND", "Product was not found.", 404)

        target_category = (
            payload.category.value if payload.category else product.category
        )
        if (
            target_category
            in (
                ProductCategory.ORGANIC_INPUTS.value,
                ProductCategory.BIO_PESTICIDES.value,
            )
            and payload.approval_status == ApprovalStatus.APPROVED
        ):
            has_ingredients = bool(product.active_ingredients or product.active_ingredient)
            has_desc = bool(product.description and product.description.strip())
            if not (has_ingredients and has_desc):
                raise AppError(
                    "MISSING_ORGANIC_SUPPORT",
                    "Organic or bio-pesticide products require active ingredients and description before approval.",
                    422,
                )

        product.approval_status = payload.approval_status.value
        if payload.category:
            product.category = payload.category.value
        if payload.registration_reference is not None:
            product.registration_reference = payload.registration_reference.strip() or None
        if payload.label_document_url is not None:
            product.label_document_url = payload.label_document_url

        self.db.add(product)
        self.db.commit()
        self.db.refresh(product)

        self.audit_logs.create(
            actor_user_id=admin_user.id,
            action=f"admin.product.{payload.approval_status.value}",
            resource_type="product",
            resource_id=product.id,
            metadata_json={"category": product.category},
        )
        return AdminActionResponse(
            resource_type="product",
            resource_id=product.id,
            status=product.approval_status,
            updated_at=product.updated_at,
        )

    def admin_review_listing(
        self,
        *,
        admin_user: User,
        listing_id: str,
        payload: AdminListingReviewRequest,
    ) -> AdminActionResponse:
        listing = self.repo.get_listing_by_id(listing_id)
        if listing is None:
            raise AppError("LISTING_NOT_FOUND", "Listing was not found.", 404)

        if payload.listing_status == ApprovalStatus.APPROVED:
            if listing.seller.verification_status != SellerVerificationStatus.VERIFIED.value:
                raise AppError(
                    "SELLER_NOT_VERIFIED",
                    "Only verified sellers can publish approved listings.",
                    400,
                )
            if listing.product.approval_status != ApprovalStatus.APPROVED.value:
                raise AppError(
                    "PRODUCT_NOT_APPROVED",
                    "Product must be approved before approving its listing.",
                    400,
                )
            is_pesticide = (
                listing.product.category in PESTICIDE_CATEGORIES
                or listing.product.usage_type in CHEMICAL_USAGE_TYPES
            )
            if is_pesticide and not (
                listing.seller.seller_license_reference
                and listing.seller.seller_license_reference.strip()
            ):
                raise AppError(
                    "SELLER_LICENSE_REQUIRED",
                    "Pesticide listings require a verified seller licence reference before approval.",
                    400,
                )

        if payload.purchase_url is not None:
            listing.purchase_url = payload.purchase_url
        listing.listing_status = payload.listing_status.value
        if payload.listing_status == ApprovalStatus.APPROVED:
            listing.last_verified_at = utc_now()

        self.db.add(listing)
        self.db.commit()
        self.db.refresh(listing)

        self.audit_logs.create(
            actor_user_id=admin_user.id,
            action=f"admin.listing.{payload.listing_status.value}",
            resource_type="listing",
            resource_id=listing.id,
            metadata_json={"seller_id": listing.seller_id},
        )
        return AdminActionResponse(
            resource_type="listing",
            resource_id=listing.id,
            status=listing.listing_status,
            updated_at=listing.updated_at,
        )

    def admin_verify_label(
        self,
        *,
        admin_user: User,
        label_id: str,
        payload: AdminLabelVerifyRequest,
    ) -> AdminActionResponse:
        label = self.repo.get_label_by_id(label_id)
        if label is None:
            raise AppError("LABEL_NOT_FOUND", "Product label record was not found.", 404)

        now = utc_now()
        label.verification_status = payload.verification_status.value
        if payload.verification_status == LabelVerificationStatus.VERIFIED:
            label.verified_by = admin_user.id
            label.verified_at = now
        self.db.add(label)
        self.db.flush()

        # Sync parent product label_verified flag accurately
        product = self.repo.get_product_by_id(label.product_id)
        if product is not None:
            has_verified = any(
                lbl.verification_status == LabelVerificationStatus.VERIFIED.value
                for lbl in product.labels
            )
            product.label_verified = has_verified
            self.db.add(product)

        self.db.commit()
        self.db.refresh(label)

        self.audit_logs.create(
            actor_user_id=admin_user.id,
            action=f"admin.label.{payload.verification_status.value}",
            resource_type="product_label",
            resource_id=label.id,
            metadata_json={"product_id": label.product_id},
        )
        return AdminActionResponse(
            resource_type="product_label",
            resource_id=label.id,
            status=label.verification_status,
            updated_at=label.updated_at,
        )
