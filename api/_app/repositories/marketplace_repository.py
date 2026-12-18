"""Repository for marketplace products, sellers, listings, and verified labels."""

from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from _app.core.marketplace import ApprovalStatus
from _app.models.listing import Listing
from _app.models.product import Product, ProductLabel
from _app.models.seller import Seller


class MarketplaceRepository:
    """Encapsulates eager-loaded SQLAlchemy queries to avoid N+1 problems."""

    def __init__(self, db: Session) -> None:
        self.db = db

    @staticmethod
    def _product_load_options() -> tuple:
        return (
            selectinload(Product.listings)
            .selectinload(Listing.seller)
            .selectinload(Seller.reviews),
            selectinload(Product.labels),
        )

    def list_approved_products(self) -> list[Product]:
        """Return all approved products with listings, sellers, reviews, and labels."""
        stmt = (
            select(Product)
            .where(Product.approval_status == ApprovalStatus.APPROVED.value)
            .options(*self._product_load_options())
        )
        return list(self.db.scalars(stmt).all())

    def get_approved_product_by_id(self, product_id: str) -> Product | None:
        """Fetch a single approved product with related listings and labels."""
        stmt = (
            select(Product)
            .where(
                Product.id == product_id,
                Product.approval_status == ApprovalStatus.APPROVED.value,
            )
            .options(*self._product_load_options())
        )
        return self.db.scalar(stmt)

    def get_approved_products_by_ids(self, product_ids: list[str]) -> list[Product]:
        """Fetch multiple approved products by ID list."""
        stmt = (
            select(Product)
            .where(
                Product.id.in_(product_ids),
                Product.approval_status == ApprovalStatus.APPROVED.value,
            )
            .options(*self._product_load_options())
        )
        return list(self.db.scalars(stmt).all())

    def get_seller_by_id(self, seller_id: str) -> Seller | None:
        return self.db.scalar(select(Seller).where(Seller.id == seller_id))

    def get_product_by_id(self, product_id: str) -> Product | None:
        return self.db.scalar(
            select(Product)
            .where(Product.id == product_id)
            .options(selectinload(Product.labels))
        )

    def get_listing_by_id(self, listing_id: str) -> Listing | None:
        return self.db.scalar(
            select(Listing)
            .where(Listing.id == listing_id)
            .options(selectinload(Listing.seller), selectinload(Listing.product))
        )

    def get_label_by_id(self, label_id: str) -> ProductLabel | None:
        return self.db.scalar(
            select(ProductLabel)
            .where(ProductLabel.id == label_id)
            .options(selectinload(ProductLabel.product))
        )
