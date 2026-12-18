import { render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import i18n from '../../../i18n';
import { ApiClientError } from '../../../services/apiClient';
import { treatmentApiService } from '../../../services/treatmentApiService';
import type { DiagnosisCreateResponse } from '../../../types/diagnosis';
import type { TreatmentRecommendationResponse } from '../../../types/treatment';
import { TreatmentSection } from '../TreatmentSection';

function makeDiagnosis(
  overrides: Partial<DiagnosisCreateResponse> = {},
  resultOverrides: Partial<DiagnosisCreateResponse['result']> = {}
): DiagnosisCreateResponse {
  return {
    diagnosis_id: 'diag-123',
    persisted: true,
    crop_name: 'Tomato',
    growth_stage: 'Vegetative',
    language: 'en',
    district: 'Jaipur',
    symptoms_reported: 'Leaf spots',
    created_at: '2026-12-17T12:00:00Z',
    ...overrides,
    result: {
      category: 'disease',
      condition_name: 'Early Blight',
      scientific_name: 'Alternaria solani',
      affected_crop: 'Tomato',
      confidence: 0.84,
      top_alternatives: [],
      visible_symptoms: ['Dark rings'],
      likely_causes: ['Humidity'],
      severity: 'medium',
      spread_risk: 'medium',
      organic_treatments: [],
      cultural_practices: [],
      preventive_measures: [],
      chemical_active_ingredients: ['Mancozeb'],
      needs_expert_referral: false,
      referral_reason: null,
      disclaimer:
        'AI-generated preliminary assessment. Consult an agricultural expert for confirmation.',
      ...resultOverrides,
    },
  };
}

function makeTreatmentResponse(
  overrides: Partial<TreatmentRecommendationResponse> = {}
): TreatmentRecommendationResponse {
  return {
    diagnosis_id: 'diag-123',
    crop: 'Tomato',
    condition: 'Early Blight',
    category: 'disease',
    requested_language: 'en',
    resolved_language: 'en',
    fallback_language_used: false,
    preliminary_only: false,
    expert_review_required: false,
    data_status: 'demo',
    safety_notice: 'Educational demo records marked pending_review are not yet verified.',
    chemical_safety_notice:
      'Chemical product recommendations and label-based usage instructions will be available only after matching verified product-label information.',
    empty_reason: null,
    recommendations: {
      organic: [
        {
          id: 'rec-org-1',
          treatment_type: 'organic',
          title: 'Organic Canopy Hygiene',
          description: 'Apply clean organic mulch around the plant base.',
          instructions: ['Mulch soil around base'],
          precautions: ['Slows spread only'],
          applicable_growth_stages: [],
          source_name: 'KisanSathi Curated Demo Dataset',
          source_url: null,
          source_type: 'educational_demo',
          verification_status: 'pending_review',
          is_demo: true,
          language: 'en',
          is_provisional_translation: false,
        },
      ],
      biological: [],
      cultural: [
        {
          id: 'rec-cul-1',
          treatment_type: 'cultural',
          title: 'Sanitation and Basal Irrigation',
          description: 'Irrigate at root zone in the morning.',
          instructions: ['Prune lower spotted leaves'],
          precautions: ['Do not compost infected leaves'],
          applicable_growth_stages: ['Vegetative'],
          source_name: 'KisanSathi Curated Demo Dataset',
          source_url: null,
          source_type: 'educational_demo',
          verification_status: 'pending_review',
          is_demo: true,
          language: 'en',
          is_provisional_translation: false,
        },
      ],
      preventive: [
        {
          id: 'rec-pre-1',
          treatment_type: 'preventive',
          title: 'Crop Rotation and Spacing',
          description: 'Avoid consecutive solanaceous crops.',
          instructions: ['Rotate every season'],
          precautions: ['Reduces pressure only'],
          applicable_growth_stages: [],
          source_name: 'KisanSathi Curated Demo Dataset',
          source_url: null,
          source_type: 'educational_demo',
          verification_status: 'pending_review',
          is_demo: true,
          language: 'en',
          is_provisional_translation: false,
        },
      ],
      chemical_guidance: [],
    },
    ...overrides,
  };
}

describe('TreatmentSection', () => {
  beforeEach(async () => {
    vi.restoreAllMocks();
    await i18n.changeLanguage('en');
  });

  it('shows loading state and then renders organic, cultural, preventive, demo/pending badges, and chemical safety notice', async () => {
    let resolveFn!: (val: TreatmentRecommendationResponse) => void;
    const pending = new Promise<TreatmentRecommendationResponse>((resolve) => {
      resolveFn = resolve;
    });

    vi.spyOn(treatmentApiService, 'getRecommendationsForDiagnosis').mockReturnValueOnce(
      pending
    );

    render(<TreatmentSection diagnosis={makeDiagnosis()} />);

    expect(
      screen.getByText(/matching treatment guidance from knowledge base/i)
    ).toBeInTheDocument();

    resolveFn(makeTreatmentResponse());

    await waitFor(() => {
      expect(screen.getByText('Organic Canopy Hygiene')).toBeInTheDocument();
    });

    expect(screen.getByText('Sanitation and Basal Irrigation')).toBeInTheDocument();
    expect(screen.getByText('Crop Rotation and Spacing')).toBeInTheDocument();
    expect(screen.getAllByText('Pending Review').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('DEMO Data').length).toBeGreaterThanOrEqual(1);
    expect(
      screen.getByText(/Chemical product recommendations and label-based usage instructions/i)
    ).toBeInTheDocument();
    expect(screen.getByText('Mancozeb')).toBeInTheDocument();
  });

  it('shows low-confidence preliminary warning and empty state when no records match', async () => {
    vi.spyOn(treatmentApiService, 'previewRecommendationsForGuest').mockResolvedValueOnce(
      makeTreatmentResponse({
        diagnosis_id: null,
        preliminary_only: true,
        expert_review_required: true,
        data_status: 'none',
        empty_reason: 'No curated treatment records matched this condition.',
        recommendations: {
          organic: [],
          biological: [],
          cultural: [],
          preventive: [],
          chemical_guidance: [],
        },
      })
    );

    render(
      <TreatmentSection
        diagnosis={makeDiagnosis(
          { diagnosis_id: null, persisted: false },
          { confidence: 0.41 }
        )}
      />
    );

    await waitFor(() => {
      expect(
        screen.getByText(/Preliminary Guidance Only \(Low Confidence\)/i)
      ).toBeInTheDocument();
    });
    expect(screen.getByText('No Matching Treatment Records Found')).toBeInTheDocument();
  });

  it('renders error state when treatment API fails', async () => {
    vi.spyOn(treatmentApiService, 'getRecommendationsForDiagnosis').mockRejectedValueOnce(
      new ApiClientError('Server unavailable', 503, 'SERVICE_UNAVAILABLE')
    );

    render(<TreatmentSection diagnosis={makeDiagnosis()} />);

    await waitFor(() => {
      expect(screen.getByText('Unable to load treatment recommendations')).toBeInTheDocument();
    });
    expect(screen.getByText('Server unavailable')).toBeInTheDocument();
  });
});
