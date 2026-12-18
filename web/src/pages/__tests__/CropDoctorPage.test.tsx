import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CropDoctorPage } from '../CropDoctorPage';
import { ApiClientError } from '../../services/apiClient';
import { diagnosisApiService } from '../../services/diagnosisApiService';
import { useAuthStore } from '../../stores/authStore';
import { useDiagnosisStore } from '../../stores/diagnosisStore';
import type { DiagnosisCreateResponse } from '../../types/diagnosis';

function makeImageFile(name: string, type = 'image/jpeg'): File {
  return new File(['dummy-image-content'], name, { type });
}

function renderCropDoctor() {
  return render(
    <MemoryRouter initialEntries={['/crop-doctor']}>
      <Routes>
        <Route path="/crop-doctor" element={<CropDoctorPage />} />
        <Route path="/diagnosis/:diagnosisId" element={<div>Diagnosis Result Route</div>} />
      </Routes>
    </MemoryRouter>
  );
}

describe('CropDoctorPage', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    useAuthStore.setState({
      status: 'guest',
      user: null,
      isGuest: true,
      verifiedBackendProfile: null,
    });
    useDiagnosisStore.getState().clearLatestDiagnosis();
  });

  it('allows selecting up to 3 images, blocks >3, and allows removal', () => {
    renderCropDoctor();

    const galleryInput = screen.getByLabelText(/choose crop images from gallery/i);

    fireEvent.change(galleryInput, {
      target: {
        files: [makeImageFile('leaf1.jpg'), makeImageFile('leaf2.png', 'image/png')],
      },
    });

    expect(screen.getAllByAltText(/selected crop/i)).toHaveLength(2);
    expect(screen.getByText(/\(2\/3\)/)).toBeInTheDocument();

    fireEvent.change(galleryInput, {
      target: {
        files: [makeImageFile('leaf3.jpg'), makeImageFile('leaf4.jpg')],
      },
    });

    expect(
      screen.getByText(/you can upload a maximum of 3 images per diagnosis/i)
    ).toBeInTheDocument();
    expect(screen.getAllByAltText(/selected crop/i)).toHaveLength(2);

    fireEvent.click(screen.getByLabelText('Remove photo 1'));
    expect(screen.getAllByAltText(/selected crop/i)).toHaveLength(1);
    expect(screen.getByText(/\(1\/3\)/)).toBeInTheDocument();
  });

  it('validates required crop name before submitting', () => {
    renderCropDoctor();

    const galleryInput = screen.getByLabelText(/choose crop images from gallery/i);
    fireEvent.change(galleryInput, {
      target: { files: [makeImageFile('leaf1.jpg')] },
    });

    fireEvent.click(screen.getByRole('button', { name: /analyze crop health/i }));

    expect(screen.getByText(/please select or enter the crop name/i)).toBeInTheDocument();
  });

  it('shows loading state, error state on failure, and navigates to result page on success', async () => {
    let rejectFirst!: (err: Error) => void;
    const pendingPromise = new Promise<DiagnosisCreateResponse>((_resolve, reject) => {
      rejectFirst = reject;
    });

    const spy = vi
      .spyOn(diagnosisApiService, 'submitDiagnosis')
      .mockReturnValueOnce(pendingPromise);

    renderCropDoctor();

    fireEvent.change(screen.getByLabelText(/choose crop images from gallery/i), {
      target: { files: [makeImageFile('leaf1.jpg')] },
    });
    fireEvent.change(screen.getByLabelText(/crop name/i), {
      target: { value: 'Tomato' },
    });

    fireEvent.click(screen.getByRole('button', { name: /analyze crop health/i }));

    expect(spy).toHaveBeenCalledTimes(1);
    expect(screen.getByText(/compressing photos and analyzing crop health/i)).toBeInTheDocument();

    rejectFirst(
      new ApiClientError(
        'Gemini Vision is temporarily unavailable.',
        502,
        'AI_PROVIDER_UNAVAILABLE'
      )
    );

    await waitFor(() => {
      expect(
        screen.getByText(/gemini vision is temporarily unavailable/i)
      ).toBeInTheDocument();
    });

    spy.mockResolvedValueOnce({
      diagnosis_id: null,
      persisted: false,
      crop_name: 'Tomato',
      growth_stage: null,
      language: 'en',
      district: null,
      symptoms_reported: null,
      created_at: new Date().toISOString(),
      result: {
        category: 'disease',
        condition_name: 'Early Blight',
        scientific_name: 'Alternaria solani',
        affected_crop: 'Tomato',
        confidence: 0.81,
        top_alternatives: [],
        visible_symptoms: ['Concentric dark spots on lower leaves'],
        likely_causes: ['High humidity'],
        severity: 'medium',
        spread_risk: 'medium',
        organic_treatments: ['Prune affected leaves'],
        cultural_practices: ['Improve air circulation'],
        preventive_measures: ['Avoid overhead irrigation'],
        chemical_active_ingredients: ['Mancozeb'],
        needs_expert_referral: false,
        referral_reason: null,
        disclaimer:
          'AI-generated preliminary assessment. Consult an agricultural expert for confirmation.',
      },
    });

    fireEvent.click(screen.getByRole('button', { name: /analyze crop health/i }));

    await waitFor(() => {
      expect(screen.getByText('Diagnosis Result Route')).toBeInTheDocument();
    });
    expect(useDiagnosisStore.getState().latestDiagnosis?.result.condition_name).toBe(
      'Early Blight'
    );
  });
});
