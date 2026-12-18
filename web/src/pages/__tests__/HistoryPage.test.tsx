import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  buildOwnerScope,
  diagnosisTable,
  pendingDiagnosisTable,
} from '../../db';
import { diagnosisApiService } from '../../services/diagnosisApiService';
import { useAuthStore } from '../../stores/authStore';
import { useOfflineStore } from '../../stores/offlineStore';
import { HistoryPage } from '../HistoryPage';

describe('HistoryPage', () => {
  beforeEach(async () => {
    vi.restoreAllMocks();
    useOfflineStore.setState({ isOnline: true, syncState: 'idle', lastSyncError: null });
    useAuthStore.setState({
      status: 'guest',
      user: null,
      isGuest: true,
      verifiedBackendProfile: null,
    });
    const rows = await diagnosisTable.listForScope('guest');
    for (const r of rows) {
      await diagnosisTable.deleteByIdForScope('guest', r.local_id);
    }
    const qRows = await pendingDiagnosisTable.listForScope('guest');
    for (const q of qRows) {
      await pendingDiagnosisTable.removeForScope('guest', q.queue_id);
    }
  });

  it('displays local guest history, filters, exports, and deletes after confirmation', async () => {
    await diagnosisTable.saveDiagnosis(
      {
        diagnosis_id: null,
        persisted: false,
        crop_name: 'Wheat',
        growth_stage: null,
        language: 'en',
        district: 'Sikar',
        symptoms_reported: null,
        created_at: '2026-12-18T01:00:00Z',
        result: {
          category: 'disease',
          condition_name: 'Leaf Rust',
          scientific_name: null,
          affected_crop: 'Wheat',
          confidence: 0.88,
          top_alternatives: [],
          visible_symptoms: ['Orange pustules'],
          likely_causes: ['Fungal spores'],
          severity: 'medium',
          spread_risk: 'medium',
          organic_treatments: [],
          cultural_practices: [],
          preventive_measures: [],
          chemical_active_ingredients: [],
          needs_expert_referral: false,
          referral_reason: null,
          disclaimer: 'Preliminary assessment.',
        },
      },
      'guest'
    );

    render(
      <MemoryRouter>
        <HistoryPage />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('Leaf Rust')).toBeInTheDocument();
    });
    expect(screen.getByText(/guest diagnosis records remain strictly on this device/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /export json/i })).toBeEnabled();
    expect(screen.getByRole('button', { name: /export csv/i })).toBeEnabled();

    fireEvent.click(screen.getByRole('button', { name: /^delete$/i }));
    fireEvent.click(screen.getByRole('button', { name: /confirm delete/i }));

    await waitFor(() => {
      expect(screen.getByText(/local diagnosis deleted from this device/i)).toBeInTheDocument();
    });
  });

  it('deletes authenticated synced record on server before removing local cache', async () => {
    useAuthStore.setState({
      status: 'authenticated',
      user: {
        uid: 'auth-uid-hist',
        email: 'hist@example.com',
        emailVerified: true,
        phoneNumber: null,
        displayName: 'Farmer H',
        photoURL: null,
        providerId: 'google.com',
      },
      isGuest: false,
    });
    const scope = buildOwnerScope('auth-uid-hist');
    await diagnosisTable.clearAuthenticatedUserData(scope);

    await diagnosisTable.saveDiagnosis(
      {
        diagnosis_id: 'srv-del-99',
        persisted: true,
        crop_name: 'Tomato',
        growth_stage: null,
        language: 'en',
        district: 'Jaipur',
        symptoms_reported: null,
        created_at: '2026-12-18T02:00:00Z',
        result: {
          category: 'disease',
          condition_name: 'Early Blight',
          scientific_name: null,
          affected_crop: 'Tomato',
          confidence: 0.79,
          top_alternatives: [],
          visible_symptoms: ['Spots'],
          likely_causes: ['Fungus'],
          severity: 'medium',
          spread_risk: 'low',
          organic_treatments: [],
          cultural_practices: [],
          preventive_measures: [],
          chemical_active_ingredients: [],
          needs_expert_referral: false,
          referral_reason: null,
          disclaimer: 'Preliminary assessment.',
        },
      },
      scope
    );

    const deleteSpy = vi
      .spyOn(diagnosisApiService, 'deleteDiagnosis')
      .mockResolvedValue({ deleted: true, diagnosis_id: 'srv-del-99' });

    render(
      <MemoryRouter>
        <HistoryPage />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('Early Blight')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /^delete$/i }));
    fireEvent.click(screen.getByRole('button', { name: /confirm delete/i }));

    await waitFor(() => {
      expect(deleteSpy).toHaveBeenCalledWith('srv-del-99');
      expect(
        screen.getByText(/diagnosis deleted from both cloud account and local cache/i)
      ).toBeInTheDocument();
    });
  });
});
