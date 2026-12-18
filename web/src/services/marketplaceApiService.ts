import { firebaseAuth } from '../config/firebase';
import { ApiClientError, apiClient } from './apiClient';
import type { DiagnosisCreateResponse } from '../types/diagnosis';
import type {
  MarketplaceCompareResponse,
  MarketplaceListParams,
  MarketplaceProductDetailResponse,
  MarketplaceProductListResponse,
  MarketplaceRecommendationResponse,
} from '../types/marketplace';

export const marketplaceApiService = {
  listProducts(
    params: MarketplaceListParams = {},
    signal?: AbortSignal
  ): Promise<MarketplaceProductListResponse> {
    const query = new URLSearchParams();
    if (params.search?.trim()) query.set('search', params.search.trim());
    if (params.category?.trim()) query.set('category', params.category.trim());
    if (params.crop?.trim()) query.set('crop', params.crop.trim());
    if (params.condition?.trim()) query.set('condition', params.condition.trim());
    if (params.active_ingredient?.trim()) {
      query.set('active_ingredient', params.active_ingredient.trim());
    }
    if (params.sort) query.set('sort', params.sort);
    if (params.page) query.set('page', String(params.page));
    if (params.page_size) query.set('page_size', String(params.page_size));

    const qs = query.toString();
    return apiClient.get<MarketplaceProductListResponse>(
      qs ? `/v1/marketplace/products?${qs}` : '/v1/marketplace/products',
      { signal }
    );
  },

  getProductDetail(
    productId: string,
    signal?: AbortSignal
  ): Promise<MarketplaceProductDetailResponse> {
    return apiClient.get<MarketplaceProductDetailResponse>(
      `/v1/marketplace/products/${encodeURIComponent(productId)}`,
      { signal }
    );
  },

  compareProducts(
    productIds: string[],
    signal?: AbortSignal
  ): Promise<MarketplaceCompareResponse> {
    return apiClient.post<MarketplaceCompareResponse>('/v1/marketplace/compare', {
      body: { product_ids: productIds },
      signal,
    });
  },

  async getRecommendationsForDiagnosis(
    diagnosisId: string,
    signal?: AbortSignal
  ): Promise<MarketplaceRecommendationResponse> {
    const currentUser = firebaseAuth?.currentUser;
    if (!currentUser) {
      throw new ApiClientError(
        'Sign in to fetch marketplace recommendations for saved diagnoses.',
        401,
        'UNAUTHORIZED'
      );
    }

    const idToken = await currentUser.getIdToken();
    return apiClient.get<MarketplaceRecommendationResponse>(
      `/v1/marketplace/recommendations/${encodeURIComponent(diagnosisId)}`,
      {
        headers: { Authorization: `Bearer ${idToken}` },
        signal,
      }
    );
  },

  previewRecommendationsForGuest(
    diagnosis: DiagnosisCreateResponse,
    signal?: AbortSignal
  ): Promise<MarketplaceRecommendationResponse> {
    return apiClient.post<MarketplaceRecommendationResponse>(
      '/v1/marketplace/recommendations/preview',
      {
        body: {
          crop_name: diagnosis.crop_name,
          category: diagnosis.result.category,
          condition_name: diagnosis.result.condition_name,
          confidence: diagnosis.result.confidence,
        },
        signal,
      }
    );
  },
};
