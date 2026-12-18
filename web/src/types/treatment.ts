import type { SupportedLanguage } from './auth';

export type TreatmentType =
  | 'organic'
  | 'biological'
  | 'cultural'
  | 'preventive'
  | 'chemical_guidance';

export type VerificationStatus = 'verified' | 'pending_review' | 'rejected';
export type TreatmentDataStatus = 'verified' | 'demo' | 'mixed' | 'none';

export interface TreatmentRecommendationItem {
  id: string;
  treatment_type: TreatmentType;
  title: string;
  description: string;
  instructions: string[];
  precautions: string[];
  applicable_growth_stages: string[];
  source_name: string;
  source_url: string | null;
  source_type: string;
  verification_status: VerificationStatus;
  is_demo: boolean;
  language: SupportedLanguage;
  is_provisional_translation: boolean;
}

export interface VerifiedChemicalLabelGuidance {
  product_name: string;
  approved_crop: string;
  approved_condition: string;
  label_dosage: string;
  application_method: string;
  ppe: string | null;
  pre_harvest_interval: string | null;
  re_entry_period: string | null;
  precautions: string[];
  toxicity_band: string | null;
  registration_number: string | null;
  source_name: string;
  verification_status: 'verified';
}

export interface GroupedRecommendations {
  organic: TreatmentRecommendationItem[];
  biological: TreatmentRecommendationItem[];
  cultural: TreatmentRecommendationItem[];
  preventive: TreatmentRecommendationItem[];
  chemical_guidance: VerifiedChemicalLabelGuidance[];
}

export interface TreatmentRecommendationResponse {
  diagnosis_id: string | null;
  crop: string;
  condition: string;
  category: string;
  requested_language: SupportedLanguage;
  resolved_language: SupportedLanguage;
  fallback_language_used: boolean;
  preliminary_only: boolean;
  expert_review_required: boolean;
  data_status: TreatmentDataStatus;
  safety_notice: string;
  chemical_safety_notice: string;
  empty_reason: string | null;
  recommendations: GroupedRecommendations;
}
