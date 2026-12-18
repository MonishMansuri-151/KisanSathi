export interface CategoryInfo {
  key: string;
  label: string;
}

export interface MarketplaceSellerPublic {
  id: string;
  business_name: string;
  region: string;
  contact: string;
  verification_status: string;
  verified_at: string | null;
  is_demo: boolean;
  approved_review_count: number;
  average_rating: number | null;
}

export interface MarketplaceListingPublic {
  id: string;
  price: number;
  currency: string;
  pack_size: string;
  unit: string;
  stock_status: string;
  purchase_url: string | null;
  listing_status: string;
  last_verified_at: string | null;
  is_demo: boolean;
  seller: MarketplaceSellerPublic;
}

export interface VerifiedProductLabelPublic {
  id: string;
  approved_crops: string[];
  target_pests_or_diseases: string[];
  active_ingredient: string;
  formulation: string | null;
  approved_dosage: string;
  application_method: string;
  water_volume_or_basis: string | null;
  pre_harvest_interval: string | null;
  re_entry_period: string | null;
  ppe_requirements: string | null;
  safety_precautions: string[];
  toxicity_information: string | null;
  antidote_information: string | null;
  label_source: string;
  label_document_reference: string | null;
  verification_status: string;
  verified_at: string | null;
}

export interface MarketplaceProductSummary {
  id: string;
  name: string;
  brand: string | null;
  description: string | null;
  category: string;
  category_label: string;
  usage_type: string;
  active_ingredients: string[];
  supported_crops: string[];
  target_conditions: string[];
  image_url: string | null;
  label_verified: boolean;
  is_demo: boolean;
  lowest_price: number | null;
  currency: string | null;
  stock_status: string | null;
  primary_seller_name: string | null;
  primary_seller_verification_status: string | null;
  listing_count: number;
}

export interface MarketplaceProductListResponse {
  items: MarketplaceProductSummary[];
  total: number;
  page: number;
  page_size: number;
  total_pages: number;
  categories: CategoryInfo[];
}

export interface MarketplaceProductDetailResponse {
  id: string;
  name: string;
  brand: string | null;
  description: string | null;
  category: string;
  category_label: string;
  usage_type: string;
  active_ingredients: string[];
  formulation: string | null;
  supported_crops: string[];
  target_conditions: string[];
  registration_reference: string | null;
  image_url: string | null;
  label_document_url: string | null;
  label_verified: boolean;
  is_demo: boolean;
  listings: MarketplaceListingPublic[];
  verified_labels: VerifiedProductLabelPublic[];
  label_notice: string | null;
}

export interface MarketplaceCompareItem {
  id: string;
  name: string;
  brand: string | null;
  category: string;
  category_label: string;
  usage_type: string;
  active_ingredients: string[];
  formulation: string | null;
  supported_crops: string[];
  target_conditions: string[];
  lowest_price: number | null;
  currency: string | null;
  stock_status: string | null;
  seller_name: string | null;
  seller_verification_status: string | null;
  purchase_url: string | null;
  label_verified: boolean;
  approved_dosage: string | null;
  pre_harvest_interval: string | null;
  is_demo: boolean;
}

export interface MarketplaceCompareResponse {
  items: MarketplaceCompareItem[];
}

export interface MarketplaceRecommendationResponse {
  diagnosis_id: string | null;
  crop: string;
  condition: string;
  category: string;
  confidence: number;
  chemicals_restricted: boolean;
  restriction_reason: string | null;
  disclaimer: string;
  items: MarketplaceProductSummary[];
}

export type MarketplaceSort =
  | 'name_asc'
  | 'name_desc'
  | 'price_asc'
  | 'price_desc'
  | 'newest';

export interface MarketplaceListParams {
  search?: string;
  category?: string;
  crop?: string;
  condition?: string;
  active_ingredient?: string;
  sort?: MarketplaceSort;
  page?: number;
  page_size?: number;
}
