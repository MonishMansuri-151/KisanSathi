import type { SupportedLanguage } from './auth';

export type DiagnosisCategory =
  | 'disease'
  | 'pest'
  | 'nutrient_deficiency'
  | 'healthy'
  | 'unclear';

export type SeverityLevel = 'low' | 'medium' | 'high' | 'unknown';
export type SpreadRiskLevel = 'low' | 'medium' | 'high' | 'unknown';

export interface DiagnosisAlternative {
  condition_name: string;
  reason: string;
}

export interface GeminiDiagnosisPayload {
  category: DiagnosisCategory;
  condition_name: string;
  scientific_name: string | null;
  affected_crop: string;
  confidence: number;
  top_alternatives: DiagnosisAlternative[];
  visible_symptoms: string[];
  likely_causes: string[];
  severity: SeverityLevel;
  spread_risk: SpreadRiskLevel;
  organic_treatments: string[];
  cultural_practices: string[];
  preventive_measures: string[];
  chemical_active_ingredients: string[];
  needs_expert_referral: boolean;
  referral_reason: string | null;
  disclaimer: string;
}

export interface DiagnosisCreateResponse {
  diagnosis_id: string | null;
  client_request_id?: string | null;
  persisted: boolean;
  crop_name: string;
  growth_stage: string | null;
  language: SupportedLanguage;
  district: string | null;
  symptoms_reported: string | null;
  created_at: string;
  result: GeminiDiagnosisPayload;
}

export interface DiagnosisSubmitInput {
  images: File[];
  cropName: string;
  growthStage?: string;
  language: SupportedLanguage;
  symptoms?: string;
  district?: string;
  clientRequestId?: string;
}

export interface DiagnosisHistoryListResponse {
  items: DiagnosisCreateResponse[];
  total: number;
  limit: number;
  offset: number;
}

export interface DiagnosisDeleteResponse {
  deleted: boolean;
  diagnosis_id: string;
}
