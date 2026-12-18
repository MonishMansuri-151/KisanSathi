import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Alert,
  Button,
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
  EmptyState,
  Spinner,
} from '../ui';
import { treatmentCacheTable } from '../../db';
import { ApiClientError } from '../../services/apiClient';
import { treatmentApiService } from '../../services/treatmentApiService';
import type { SupportedLanguage } from '../../types/auth';
import type { DiagnosisCreateResponse } from '../../types/diagnosis';
import type { TreatmentRecommendationResponse } from '../../types/treatment';
import { BiologicalTreatmentCard } from './BiologicalTreatmentCard';
import { ChemicalSafetyNotice } from './ChemicalSafetyNotice';
import { CulturalPracticeCard } from './CulturalPracticeCard';
import { OrganicTreatmentCard } from './OrganicTreatmentCard';
import { PreventionCard } from './PreventionCard';

type TreatmentLoadState =
  | { status: 'loading' }
  | {
      status: 'ready';
      data: TreatmentRecommendationResponse;
      cachedAt?: string | null;
      isCached?: boolean;
    }
  | { status: 'error'; message: string };

export interface TreatmentSectionProps {
  diagnosis: DiagnosisCreateResponse;
}

export function TreatmentSection({ diagnosis }: TreatmentSectionProps) {
  const { t, i18n } = useTranslation();
  const activeLanguage = ((i18n.language as SupportedLanguage) ||
    diagnosis.language ||
    'en') as SupportedLanguage;

  const [state, setState] = useState<TreatmentLoadState>({ status: 'loading' });

  const fetchTreatments = useCallback(
    async (signal?: AbortSignal) => {
      setState({ status: 'loading' });
      try {
        const data =
          diagnosis.persisted && diagnosis.diagnosis_id
            ? await treatmentApiService.getRecommendationsForDiagnosis(
                diagnosis.diagnosis_id,
                activeLanguage,
                signal
              )
            : await treatmentApiService.previewRecommendationsForGuest(
                diagnosis,
                activeLanguage,
                signal
              );

        try {
          await treatmentCacheTable.cacheRecommendations(data);
        } catch {
          // Non-fatal if IndexedDB quota is exceeded.
        }

        if (!signal?.aborted) {
          setState({ status: 'ready', data, isCached: false });
        }
      } catch (error) {
        if (signal?.aborted) return;

        const isConnectivityFailure =
          (typeof navigator !== 'undefined' && navigator.onLine === false) ||
          !(error instanceof ApiClientError && error.status >= 400);

        if (isConnectivityFailure) {
          try {
            const cached = await treatmentCacheTable.getCachedRecommendations(
              diagnosis.result.condition_name,
              diagnosis.crop_name,
              activeLanguage
            );
            if (cached.data && !signal?.aborted) {
              setState({
                status: 'ready',
                data: cached.data,
                cachedAt: cached.cachedAt,
                isCached: true,
              });
              return;
            }
          } catch {
            // Ignore cache fallback errors and report API error.
          }
        }

        const message =
          error instanceof ApiClientError
            ? error.message
            : t('diagnosisResult.treatments.errorTitle');
        setState({ status: 'error', message });
      }
    },
    [activeLanguage, diagnosis, t]
  );

  useEffect(() => {
    const controller = new AbortController();
    void fetchTreatments(controller.signal);
    return () => controller.abort();
  }, [fetchTreatments]);

  if (state.status === 'loading') {
    return (
      <Card>
        <CardHeader>
          <CardTitle>{t('diagnosisResult.treatments.heading')}</CardTitle>
          <CardDescription>{t('diagnosisResult.treatments.subtitle')}</CardDescription>
        </CardHeader>
        <div className="mt-4 rounded-md border border-border-subtle bg-surface-page p-4">
          <Spinner label={t('diagnosisResult.treatments.loading')} />
        </div>
      </Card>
    );
  }

  if (state.status === 'error') {
    return (
      <Card>
        <CardHeader>
          <CardTitle>{t('diagnosisResult.treatments.heading')}</CardTitle>
        </CardHeader>
        <div className="mt-4 space-y-3">
          <Alert variant="error" title={t('diagnosisResult.treatments.errorTitle')}>
            {state.message}
          </Alert>
          <Button
            variant="outline"
            onClick={() => void fetchTreatments()}
            className="print:hidden"
          >
            {t('diagnosisResult.actions.retry')}
          </Button>
        </div>
      </Card>
    );
  }

  const payload = state.data;
  const recs = payload.recommendations;
  const totalNonChemicalCount =
    recs.organic.length +
    recs.biological.length +
    recs.cultural.length +
    recs.preventive.length;

  const isUnclear = diagnosis.result.category === 'unclear';
  const isLowConfidence = diagnosis.result.confidence < 0.55;

  return (
    <section aria-labelledby="treatment-section-heading" className="space-y-4">
      <div>
        <h2
          id="treatment-section-heading"
          className="text-lg font-semibold text-ink-primary sm:text-xl"
        >
          {t('diagnosisResult.treatments.heading')}
        </h2>
        <p className="mt-1 text-sm text-ink-secondary">
          {t('diagnosisResult.treatments.subtitle')}
        </p>
      </div>

      {state.isCached && (
        <Alert variant="warning" title={t('offline.cachedDataBadge')}>
          {t('offline.cachedTreatmentNote', {
            time: state.cachedAt
              ? new Date(state.cachedAt).toLocaleString()
              : t('weather.unavailable'),
          })}
        </Alert>
      )}

      {isLowConfidence && !isUnclear && (
        <Alert
          variant="warning"
          title={t('diagnosisResult.treatments.preliminaryWarningTitle')}
        >
          {t('diagnosisResult.treatments.preliminaryWarningBody')}
        </Alert>
      )}

      {payload.safety_notice && (
        <Alert variant={payload.expert_review_required ? 'warning' : 'info'}>
          {payload.safety_notice}
        </Alert>
      )}

      {payload.fallback_language_used && (
        <Alert variant="info">
          {t('diagnosisResult.treatments.fallbackLanguageNotice')}
        </Alert>
      )}

      {isUnclear ? (
        <Card>
          <Alert
            variant="warning"
            title={t('diagnosisResult.treatments.unclearRestrictionTitle')}
          >
            {payload.empty_reason}
          </Alert>
        </Card>
      ) : totalNonChemicalCount === 0 ? (
        <Card>
          <EmptyState
            title={t('diagnosisResult.treatments.emptyTitle')}
            description={
              payload.empty_reason || t('diagnosisResult.treatments.culturalEmpty')
            }
          />
        </Card>
      ) : (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <OrganicTreatmentCard records={recs.organic} />
            <BiologicalTreatmentCard records={recs.biological} />
          </div>
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <CulturalPracticeCard records={recs.cultural} />
            <PreventionCard records={recs.preventive} />
          </div>
        </div>
      )}

      <ChemicalSafetyNotice
        safetyNotice={payload.chemical_safety_notice}
        activeIngredientHints={diagnosis.result.chemical_active_ingredients}
      />
    </section>
  );
}
