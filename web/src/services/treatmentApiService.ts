import { firebaseAuth } from '../config/firebase';
import { ApiClientError, apiClient } from './apiClient';
import type { SupportedLanguage } from '../types/auth';
import type { DiagnosisCreateResponse } from '../types/diagnosis';
import type { TreatmentRecommendationResponse } from '../types/treatment';

export const treatmentApiService = {
  async getRecommendationsForDiagnosis(
    diagnosisId: string,
    language: SupportedLanguage,
    signal?: AbortSignal
  ): Promise<TreatmentRecommendationResponse> {
    const currentUser = firebaseAuth?.currentUser;
    if (!currentUser) {
      throw new ApiClientError(
        'Sign in to fetch treatment recommendations for saved diagnoses.',
        401,
        'UNAUTHORIZED'
      );
    }

    const idToken = await currentUser.getIdToken();
    const query = new URLSearchParams({ language }).toString();
    return apiClient.get<TreatmentRecommendationResponse>(
      `/v1/treatments/recommendations/${encodeURIComponent(diagnosisId)}?${query}`,
      {
        headers: {
          Authorization: `Bearer ${idToken}`,
        },
        signal,
      }
    );
  },

  async previewRecommendationsForGuest(
    diagnosis: DiagnosisCreateResponse,
    language: SupportedLanguage,
    signal?: AbortSignal
  ): Promise<TreatmentRecommendationResponse> {
    return apiClient.post<TreatmentRecommendationResponse>(
      '/v1/treatments/recommendations/preview',
      {
        body: {
          crop_name: diagnosis.crop_name,
          category: diagnosis.result.category,
          condition_name: diagnosis.result.condition_name,
          confidence: diagnosis.result.confidence,
          severity: diagnosis.result.severity,
          needs_expert_referral: diagnosis.result.needs_expert_referral,
          growth_stage: diagnosis.growth_stage,
          language,
        },
        signal,
      }
    );
  },
};
