# KisanSathi – Phase 7: Smart Agri Medicine Marketplace

## Marketplace Architecture

- **Public Routes (Frontend):**
  - `/marketplace` (`MarketplacePage`): Server-side search, category/crop/condition filters, sort, pagination, and product comparison selection (max 3).
  - `/marketplace/products/:productId` (`ProductDetailPage`): Product details, verified seller listings, safe HTTPS external purchase links, and verified label safety info.
  - `/marketplace/compare` (`MarketplaceComparePage`): Side-by-side comparison of up to 3 products showing `"Not available"` for missing data.
  - Integrated into `/diagnosis/:diagnosisId` via `DiagnosisMarketplaceSection`.
- **Public Backend APIs (`api/_app/routers/marketplace.py`):**
  - `GET /api/v1/marketplace/products`
  - `GET /api/v1/marketplace/products/{product_id}`
  - `POST /api/v1/marketplace/compare`
  - `GET /api/v1/marketplace/recommendations/{diagnosis_id}` (owner-checked)
  - `POST /api/v1/marketplace/recommendations/preview` (stateless guest lookup)

## Seller Verification & Admin Workflow (`api/_app/routers/admin_marketplace.py`)

All admin endpoints require `UserRole.ADMIN` (`Depends(require_roles(UserRole.ADMIN))`):

1. **Seller Verification (`PATCH /api/v1/admin/sellers/{seller_id}/verify`):**
   - Statuses: `pending`, `verified`, `rejected`, `suspended`.
   - Sellers cannot verify their own account (`SELF_VERIFICATION_FORBIDDEN` `403`).
   - Suspending/rejecting a seller automatically suspends their approved listings.
   - Only verified sellers can publish active (`approved`) listings in the public marketplace.
2. **Product Review (`PATCH /api/v1/admin/products/{product_id}/review`):**
   - Statuses: `pending`, `approved`, `rejected`, `suspended`.
   - Organic and bio-pesticide products require supporting `active_ingredients` and `description` before approval.
3. **Listing Approval (`PATCH /api/v1/admin/listings/{listing_id}/review`):**
   - Requires verified seller + approved product.
   - Pesticide categories (`fungicides`, `insecticides`, `herbicides`) and `chemical` usage types require `seller_license_reference` before approval.
   - External `purchase_url` must be a valid `https://` URL.
4. **Product-Label Verification (`PATCH /api/v1/admin/labels/{label_id}/verify`):**
   - Statuses: `pending_review`, `verified`, `rejected`.
   - Dosage, PHI, re-entry period, PPE, toxicity, and antidote details are exposed ONLY when `product.label_verified == True` and `label.verification_status == 'verified'`.
   - When unverified, the API and UI display: *"Verified usage instructions are not currently available. Please consult the official product label and a qualified agricultural expert."*

## Demo vs Verified Catalogue Records

- Records created by `api/_app/database/seed_marketplace.py` are explicitly marked `is_demo=True`, carry `DEMO` badges in the UI, have `label_verified=False`, and have `purchase_url=None`. No real commercial brands, registration numbers, or verified chemical pesticide dosages are fabricated.
