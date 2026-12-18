import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import i18n from '../../i18n';
import { ApiClientError } from '../../services/apiClient';
import { diagnosisApiService } from '../../services/diagnosisApiService';
import { marketplaceApiService } from '../../services/marketplaceApiService';
import { treatmentApiService } from '../../services/treatmentApiService';
import { useAuthStore } from '../../stores/authStore';
import { useDiagnosisStore } from '../../stores/diagnosisStore';
import type { DiagnosisCreateResponse } from '../../types/diagnosis';
import { DiagnosisResultPage } from '../DiagnosisResultPage';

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
    symptoms_reported: 'Dark rings on leaves',
    created_at: '2026-12-17T12:00:00Z',
    ...overrides,
    result: {
      category: 'disease',
      condition_name: 'Early Blight',
      scientific_name: 'Alternaria solani',
      affected_crop: 'Tomato',
      confidence: 0.85,
      top_alternatives: [
        { condition_name: 'Septoria Leaf Spot', reason: 'Similar spots on older leaves' },
      ],
      visible_symptoms: ['Concentric brown rings on lower foliage'],
      likely_causes: ['Warm humid conditions'],
      severity: 'medium',
      spread_risk: 'medium',
      organic_treatments: ['Prune lower leaves'],
      cultural_practices: ['Improve spacing'],
      preventive_measures: ['Crop rotation'],
      chemical_active_ingredients: ['Mancozeb'],
      needs_expert_referral: false,
      referral_reason: null,
      disclaimer:
        'AI-generated preliminary assessment. Consult an agricultural expert for confirmation.',
      ...resultOverrides,
    },
  };
}

function renderResultRoute(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/diagnosis/:diagnosisId" element={<DiagnosisResultPage />} />
        <Route path="/crop-doctor" element={<div>Crop Doctor Page</div>} />
        <Route path="/" element={<div>Dashboard Page</div>} />
      </Routes>
    </MemoryRouter>
  );
}

describe('DiagnosisResultPage', () => {
  beforeEach(async () => {
    vi.restoreAllMocks();
    await i18n.changeLanguage('en');
    vi.spyOn(treatmentApiService, 'getRecommendationsForDiagnosis').mockResolvedValue({
      diagnosis_id: 'diag-123',
      crop: 'Tomato',
      condition: 'Early Blight',
      category: 'disease',
      requested_language: 'en',
      resolved_language: 'en',
      fallback_language_used: false,
      preliminary_only: false,
      expert_review_required: false,
      data_status: 'none',
      safety_notice: 'Follow verified agricultural guidance.',
      chemical_safety_notice:
        'Chemical product recommendations and label-based usage instructions will be available only after matching verified product-label information.',
      empty_reason: 'No curated treatment records matched.',
      recommendations: {
        organic: [],
        biological: [],
        cultural: [],
        preventive: [],
        chemical_guidance: [],
      },
    });
    vi.spyOn(marketplaceApiService, 'getRecommendationsForDiagnosis').mockResolvedValue({
      diagnosis_id: 'diag-123',
      crop: 'Tomato',
      condition: 'Early Blight',
      category: 'disease',
      confidence: 0.85,
      chemicals_restricted: false,
      restriction_reason: null,
      disclaimer:
        'Product matching is informational only and does not replace expert agricultural advice.',
      items: [],
    });
    vi.spyOn(marketplaceApiService, 'previewRecommendationsForGuest').mockResolvedValue({
      diagnosis_id: null,
      crop: 'Tomato',
      condition: 'Early Blight',
      category: 'disease',
      confidence: 0.85,
      chemicals_restricted: false,
      restriction_reason: null,
      disclaimer:
        'Product matching is informational only and does not replace expert agricultural advice.',
      items: [],
    });
    vi.spyOn(treatmentApiService, 'previewRecommendationsForGuest').mockResolvedValue({
      diagnosis_id: null,
      crop: 'Tomato',
      condition: 'Early Blight',
      category: 'disease',
      requested_language: 'en',
      resolved_language: 'en',
      fallback_language_used: false,
      preliminary_only: false,
      expert_review_required: false,
      data_status: 'none',
      safety_notice: 'Follow verified agricultural guidance.',
      chemical_safety_notice:
        'Chemical product recommendations and label-based usage instructions will be available only after matching verified product-label information.',
      empty_reason: 'No curated treatment records matched.',
      recommendations: {
        organic: [],
        biological: [],
        cultural: [],
        preventive: [],
        chemical_guidance: [],
      },
    });
    vi.spyOn(marketplaceApiService, 'getRecommendationsForDiagnosis').mockResolvedValue({
      diagnosis_id: 'diag-123',
      crop: 'Tomato',
      condition: 'Early Blight',
      category: 'disease',
      confidence: 0.85,
      chemicals_restricted: false,
      restriction_reason: null,
      disclaimer:
        'Product matching is informational only and does not replace expert agricultural advice.',
      items: [],
    });
    vi.spyOn(marketplaceApiService, 'previewRecommendationsForGuest').mockResolvedValue({
      diagnosis_id: null,
      crop: 'Tomato',
      condition: 'Early Blight',
      category: 'disease',
      confidence: 0.85,
      chemicals_restricted: false,
      restriction_reason: null,
      disclaimer:
        'Product matching is informational only and does not replace expert agricultural advice.',
      items: [],
    });
    useDiagnosisStore.getState().clearLatestDiagnosis();
    useAuthStore.setState({
      status: 'authenticated',
      user: {
        uid: 'u1',
        email: 'farmer@example.com',
        emailVerified: true,
        phoneNumber: null,
        displayName: 'Farmer',
        photoURL: null,
        providerId: 'google.com',
      },
      isGuest: false,
    });
  });

  it('renders diagnosis details, high confidence, placeholders, and print controls', () => {
    useDiagnosisStore.getState().setLatestDiagnosis(makeDiagnosis());
    const printSpy = vi.spyOn(window, 'print').mockImplementation(() => undefined);

    renderResultRoute('/diagnosis/diag-123');

    expect(screen.getByText('Early Blight')).toBeInTheDocument();
    expect(screen.getByText(/Alternaria solani/)).toBeInTheDocument();
    expect(screen.getAllByText('Disease').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('85%')).toBeInTheDocument();
    expect(screen.getByText('High (80% and above)')).toBeInTheDocument();
    expect(screen.getByText('Concentric brown rings on lower foliage')).toBeInTheDocument();
    expect(screen.getByText('Warm humid conditions')).toBeInTheDocument();
    expect(screen.getByText('Septoria Leaf Spot')).toBeInTheDocument();
    expect(screen.getByText('Treatment & Prevention Guidance')).toBeInTheDocument();
    expect(screen.getByText(/not a confirmed laboratory diagnosis/i)).toBeInTheDocument();

    const printBtn = screen.getByRole('button', { name: /print diagnosis/i });
    expect(printBtn.closest('.print\\:hidden')).not.toBeNull();
    fireEvent.click(printBtn);
    expect(printSpy).toHaveBeenCalledTimes(1);
  });

  it('renders medium and low confidence states with low-confidence warning', () => {
    useDiagnosisStore
      .getState()
      .setLatestDiagnosis(makeDiagnosis({}, { confidence: 0.68 }));
    const { unmount } = renderResultRoute('/diagnosis/diag-123');
    expect(screen.getByText('68%')).toBeInTheDocument();
    expect(screen.getByText('Medium (55% to 79%)')).toBeInTheDocument();
    unmount();

    useDiagnosisStore
      .getState()
      .setLatestDiagnosis(makeDiagnosis({}, { confidence: 0.42 }));
    renderResultRoute('/diagnosis/diag-123');
    expect(screen.getByText('42%')).toBeInTheDocument();
    expect(screen.getByText('Low (Below 55%)')).toBeInTheDocument();
    expect(screen.getByText(/confidence is low/i)).toBeInTheDocument();
    expect(screen.getByText(/consult an agricultural expert/i)).toBeInTheDocument();
  });

  it('handles unclear category, expert referral warning even with high confidence, null scientific name, and empty alternatives', () => {
    useDiagnosisStore.getState().setLatestDiagnosis(
      makeDiagnosis(
        {},
        {
          category: 'unclear',
          condition_name: 'Inconclusive Leaf Spots',
          scientific_name: null,
          confidence: 0.88,
          top_alternatives: [],
          needs_expert_referral: true,
          referral_reason: 'Leaf surface is partially blurred.',
        }
      )
    );

    renderResultRoute('/diagnosis/diag-123');

    expect(screen.getAllByText('Unable to identify').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText(/unable to identify the condition clearly/i)).toBeInTheDocument();
    expect(screen.getByText(/consult an agricultural expert/i)).toBeInTheDocument();
    expect(screen.getByText(/Leaf surface is partially blurred\./)).toBeInTheDocument();
    expect(screen.queryByText(/Scientific Name/i)).not.toBeInTheDocument();
    expect(screen.queryByText('Alternative Possibilities')).not.toBeInTheDocument();
  });

  it('renders guest result and handles missing guest state gracefully', () => {
    useAuthStore.setState({ status: 'guest', user: null, isGuest: true });
    useDiagnosisStore
      .getState()
      .setLatestDiagnosis(
        makeDiagnosis({ diagnosis_id: null, persisted: false })
      );

    const { unmount } = renderResultRoute('/diagnosis/guest');
    expect(screen.getByText(/Temporary Guest Result/i)).toBeInTheDocument();
    unmount();

    useDiagnosisStore.getState().clearLatestDiagnosis();
    renderResultRoute('/diagnosis/guest');
    expect(screen.getByText('Temporary Guest Result Unavailable')).toBeInTheDocument();
  });

  it('shows loading state and retries on network error when fetching saved diagnosis', async () => {
    let rejectFirst!: (err: Error) => void;
    const pending = new Promise<DiagnosisCreateResponse>((_resolve, reject) => {
      rejectFirst = reject;
    });

    const getSpy = vi
      .spyOn(diagnosisApiService, 'getDiagnosisById')
      .mockReturnValueOnce(pending);

    renderResultRoute('/diagnosis/saved-999');

    expect(screen.getByText(/loading saved diagnosis report/i)).toBeInTheDocument();

    rejectFirst(new ApiClientError('Network timeout', 0, 'NETWORK_ERROR'));

    await waitFor(() => {
      expect(screen.getByText('Unable to Load Diagnosis')).toBeInTheDocument();
    });

    getSpy.mockResolvedValueOnce(makeDiagnosis({ diagnosis_id: 'saved-999' }));
    fireEvent.click(screen.getByRole('button', { name: /retry loading/i }));

    await waitFor(() => {
      expect(screen.getByText('Early Blight')).toBeInTheDocument();
    });
    expect(getSpy).toHaveBeenCalledTimes(2);
  });
});
