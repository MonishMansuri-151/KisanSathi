import type {
  MarketplaceListParams,
  MarketplaceProductDetailResponse,
  MarketplaceProductListResponse,
  MarketplaceProductSummary,
} from '../types/marketplace';
import {
  normalizeStorageError,
  offlineDb,
  type CachedProductRow,
  type KisanSathiOfflineDB,
} from './database';

const PRODUCT_CACHE_TTL_MS = 24 * 60 * 60 * 1000;

export const productCacheTable = {
  async cacheProductList(
    items: MarketplaceProductSummary[],
    db: KisanSathiOfflineDB = offlineDb
  ): Promise<void> {
    if (items.length === 0) return;
    try {
      const nowIso = new Date().toISOString();
      const expiresIso = new Date(Date.now() + PRODUCT_CACHE_TTL_MS).toISOString();
      const rows: CachedProductRow[] = [];

      for (const item of items) {
        const existing = await db.productCache.get(item.id);
        rows.push({
          product_id: item.id,
          product_data: item,
          detail_data: existing?.detail_data ?? null,
          cached_at: nowIso,
          last_updated_at: nowIso,
          expires_at: expiresIso,
        });
      }
      await db.productCache.bulkPut(rows);
    } catch (error) {
      throw normalizeStorageError(error);
    }
  },

  async cacheProductDetail(
    detail: MarketplaceProductDetailResponse,
    db: KisanSathiOfflineDB = offlineDb
  ): Promise<void> {
    try {
      const nowIso = new Date().toISOString();
      const expiresIso = new Date(Date.now() + PRODUCT_CACHE_TTL_MS).toISOString();
      const existing = await db.productCache.get(detail.id);
      const listSummary: MarketplaceProductSummary = existing?.product_data ?? {
        id: detail.id,
        name: detail.name,
        brand: detail.brand,
        description: detail.description,
        category: detail.category,
        category_label: detail.category_label,
        usage_type: detail.usage_type,
        active_ingredients: detail.active_ingredients,
        supported_crops: detail.supported_crops,
        target_conditions: detail.target_conditions,
        image_url: detail.image_url,
        label_verified: detail.label_verified,
        is_demo: detail.is_demo,
        lowest_price:
          detail.listings.length > 0
            ? Math.min(...detail.listings.map((l) => l.price))
            : null,
        currency: detail.listings[0]?.currency ?? 'INR',
        stock_status: detail.listings[0]?.stock_status ?? null,
        primary_seller_name: detail.listings[0]?.seller.business_name ?? null,
        primary_seller_verification_status:
          detail.listings[0]?.seller.verification_status ?? null,
        listing_count: detail.listings.length,
      };

      await db.productCache.put({
        product_id: detail.id,
        product_data: listSummary,
        detail_data: detail,
        cached_at: nowIso,
        last_updated_at: existing?.last_updated_at ?? nowIso,
        expires_at: expiresIso,
      });
    } catch (error) {
      throw normalizeStorageError(error);
    }
  },

  async getCachedProductList(
    params: MarketplaceListParams = {},
    db: KisanSathiOfflineDB = offlineDb
  ): Promise<{
    response: MarketplaceProductListResponse;
    cachedAt: string | null;
    isStale: boolean;
  }> {
    try {
      const rows = await db.productCache.toArray();
      const searchLower = params.search?.trim().toLowerCase() ?? '';
      const categoryFilter = params.category?.trim().toLowerCase() ?? '';
      const cropLower = params.crop?.trim().toLowerCase() ?? '';
      const conditionLower = params.condition?.trim().toLowerCase() ?? '';

      const filtered = rows.filter((row) => {
        const p = row.product_data;
        if (categoryFilter && p.category.toLowerCase() !== categoryFilter) {
          return false;
        }
        if (cropLower && !p.supported_crops.some((c: string) => c.toLowerCase().includes(cropLower))) {
          return false;
        }
        if (
          conditionLower &&
          !p.target_conditions.some((c: string) => c.toLowerCase().includes(conditionLower))
        ) {
          return false;
        }
        if (searchLower) {
          const hay = [
            p.name,
            p.brand ?? '',
            ...p.active_ingredients,
            ...p.supported_crops,
          ]
            .join(' ')
            .toLowerCase();
          if (!hay.includes(searchLower)) return false;
        }
        return true;
      });

      const items = filtered.map((r) => r.product_data);
      const latestCachedAt = rows.reduce<string | null>((acc, r) => {
        if (!acc || r.cached_at > acc) return r.cached_at;
        return acc;
      }, null);

      const isStale = rows.some((r) => Date.parse(r.expires_at) < Date.now());
      const pageSize = params.page_size ?? 12;
      const page = params.page ?? 1;
      const total = items.length;
      const totalPages = Math.max(1, Math.ceil(total / pageSize));
      const pagedItems = items.slice((page - 1) * pageSize, page * pageSize);

      return {
        response: {
          items: pagedItems,
          total,
          page,
          page_size: pageSize,
          total_pages: totalPages,
          categories: [],
        },
        cachedAt: latestCachedAt,
        isStale,
      };
    } catch (error) {
      throw normalizeStorageError(error);
    }
  },

  async getCachedProductDetail(
    productId: string,
    db: KisanSathiOfflineDB = offlineDb
  ): Promise<{
    detail: MarketplaceProductDetailResponse | null;
    cachedAt: string | null;
    isStale: boolean;
  }> {
    try {
      const row = await db.productCache.get(productId);
      if (!row || !row.detail_data) {
        return { detail: null, cachedAt: row?.cached_at ?? null, isStale: false };
      }
      return {
        detail: row.detail_data,
        cachedAt: row.cached_at,
        isStale: Date.parse(row.expires_at) < Date.now(),
      };
    } catch (error) {
      throw normalizeStorageError(error);
    }
  },

  async clearAll(db: KisanSathiOfflineDB = offlineDb): Promise<void> {
    try {
      await db.productCache.clear();
    } catch (error) {
      throw normalizeStorageError(error);
    }
  },
};
