import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate, useParams } from 'react-router-dom';
import {
  Alert,
  Badge,
  Button,
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
  Select,
  Spinner,
  type BadgeVariant,
} from '../components/ui';
import { TreatmentSection } from '../components/treatments';
import { TextToSpeech } from '../components/voice';
import { DiagnosisMarketplaceSection } from '../components/marketplace/DiagnosisMarketplaceSection';
import {
  buildOwnerScope,
  diagnosisTable,
  storedRowToDiagnosisResponse,
} from '../db';
import { ApiClientError } from '../services/apiClient';
import { diagnosisApiService } from '../services/diagnosisApiService';
import { useAuthStore } from '../stores/authStore';
import { useDiagnosisStore } from '../stores/diagnosisStore';
import { useLanguageStore } from '../stores/languageStore';
import type { SupportedLanguage } from '../types/auth';
import type { DiagnosisCreateResponse } from '../types/diagnosis';

type LoadState =
  | { status: 'loading' }
  | { status: 'ready'; data: DiagnosisCreateResponse }
  | { status: 'guest_missing' }
  | { status: 'not_found' }
  | { status: 'unauthorized' }
  | { status: 'invalid' }
  | { status: 'network_error'; message: string };

const UI_LANGUAGE_OPTIONS = [
  { value: 'en', label: 'English' },
  { value: 'hi', label: 'Hindi (हिन्दी)' },
  { value: 'raj', label: 'Rajasthani (राजस्थानी - Provisional)' },
];

const KNOWN_CATEGORIES = new Set([
  'disease',
  'pest',
  'nutrient_deficiency',
  'healthy',
  'unclear',
]);

const KNOWN_LEVELS = new Set(['low', 'medium', 'high', 'unknown']);

function levelBadgeVariant(level: string): BadgeVariant {
  if (level === 'low') return 'success';
  if (level === 'medium') return 'warning';
  if (level === 'high') return 'danger';
  return 'neutral';
}

function isValidDiagnosisPayload(payload: unknown): payload is DiagnosisCreateResponse {
  if (!payload || typeof payload !== 'object') return false;
  const record = payload as Partial<DiagnosisCreateResponse>;
  if (!record.result || typeof record.result !== 'object') return false;
  return (
    typeof record.crop_name === 'string' &&
    typeof record.result.condition_name === 'string' &&
    typeof record.result.confidence === 'number' &&
    !Number.isNaN(record.result.confidence)
  );
}

export function DiagnosisResultPage() {
  const { diagnosisId = '' } = useParams<{ diagnosisId: string }>();
  const navigate = useNavigate();
  const { t, i18n } = useTranslation();

  const authStatus = useAuthStore((s) => s.status);
  const authUser = useAuthStore((s) => s.user);
  const ownerScope = buildOwnerScope(authStatus === 'authenticated' ? authUser?.uid : null);
  const latestDiagnosis = useDiagnosisStore((s) => s.latestDiagnosis);
  const setLatestDiagnosis = useDiagnosisStore((s) => s.setLatestDiagnosis);
  const clearLatestDiagnosis = useDiagnosisStore((s) => s.clearLatestDiagnosis);
  const setStoreLanguage = useLanguageStore((s) => s.setLanguage);

  const [loadState, setLoadState] = useState<LoadState>({ status: 'loading' });
  const [hasUserChangedLanguage, setHasUserChangedLanguage] = useState(false);

  const fetchSavedDiagnosis = useCallback(
    async (id: string, signal?: AbortSignal) => {
      setLoadState({ status: 'loading' });
      try {
        const fetched = await diagnosisApiService.getDiagnosisById(id, signal);
        if (signal?.aborted) return;

        if (!isValidDiagnosisPayload(fetched)) {
          setLoadState({ status: 'invalid' });
          return;
        }

        try {
          await diagnosisTable.saveDiagnosis(fetched, ownerScope);
        } catch {
          // Non-fatal if IndexedDB quota is full.
        }
        setLatestDiagnosis(fetched);
        setLoadState({ status: 'ready', data: fetched });
      } catch (error) {
        if (signal?.aborted) return;

        // Fall back to offline cached copy for network/offline errors.
        if (
          !(error instanceof ApiClientError && (error.status === 404 || error.status === 401 || error.status === 403))
        ) {
          try {
            const cached = await diagnosisTable.getByIdForScope(ownerScope, id);
            if (cached) {
              const offlinePayload = storedRowToDiagnosisResponse(cached);
              setLatestDiagnosis(offlinePayload);
              setLoadState({ status: 'ready', data: offlinePayload });
              return;
            }
          } catch {
            // Fall through to error handling.
          }
        }

        if (error instanceof ApiClientError) {
          if (error.status === 404) {
            setLoadState({ status: 'not_found' });
            return;
          }
          if (error.status === 401 || error.status === 403) {
            setLoadState({ status: 'unauthorized' });
            return;
          }
          if (error.code === 'INVALID_DIAGNOSIS_RECORD') {
            setLoadState({ status: 'invalid' });
            return;
          }
          setLoadState({ status: 'network_error', message: error.message });
          return;
        }

        setLoadState({
          status: 'network_error',
          message: t('diagnosisResult.states.networkMessage'),
        });
      }
    },
    [ownerScope, setLatestDiagnosis, t]
  );

  useEffect(() => {
    if (diagnosisId === 'guest') {
      if (
        latestDiagnosis &&
        !latestDiagnosis.persisted &&
        isValidDiagnosisPayload(latestDiagnosis)
      ) {
        setLoadState({ status: 'ready', data: latestDiagnosis });
      } else {
        setLoadState({ status: 'guest_missing' });
      }
      return undefined;
    }

    if (
      latestDiagnosis &&
      (latestDiagnosis.diagnosis_id === diagnosisId ||
        latestDiagnosis.client_request_id === diagnosisId) &&
      isValidDiagnosisPayload(latestDiagnosis)
    ) {
      setLoadState({ status: 'ready', data: latestDiagnosis });
      return undefined;
    }

    if (authStatus === 'guest') {
      let active = true;
      void diagnosisTable
        .getByIdForScope('guest', diagnosisId)
        .then((cached) => {
          if (!active) return;
          if (cached) {
            setLoadState({
              status: 'ready',
              data: storedRowToDiagnosisResponse(cached),
            });
          } else {
            setLoadState({ status: 'unauthorized' });
          }
        })
        .catch(() => {
          if (active) setLoadState({ status: 'unauthorized' });
        });
      return () => {
        active = false;
      };
    }

    if (authStatus !== 'authenticated') {
      return undefined;
    }

    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      let active = true;
      void diagnosisTable
        .getByIdForScope(ownerScope, diagnosisId)
        .then((cached) => {
          if (!active) return;
          if (cached) {
            setLoadState({
              status: 'ready',
              data: storedRowToDiagnosisResponse(cached),
            });
          } else {
            setLoadState({
              status: 'network_error',
              message: t('diagnosisResult.states.networkMessage'),
            });
          }
        })
        .catch(() => {
          if (active) {
            setLoadState({
              status: 'network_error',
              message: t('diagnosisResult.states.networkMessage'),
            });
          }
        });
      return () => {
        active = false;
      };
    }

    const controller = new AbortController();
    void fetchSavedDiagnosis(diagnosisId, controller.signal);
    return () => controller.abort();
  }, [authStatus, diagnosisId, fetchSavedDiagnosis, latestDiagnosis, ownerScope, t]);

  useEffect(() => {
    if (
      !hasUserChangedLanguage &&
      loadState.status === 'ready' &&
      loadState.data.language &&
      i18n.language !== loadState.data.language
    ) {
      void i18n.changeLanguage(loadState.data.language);
    }
  }, [hasUserChangedLanguage, i18n, loadState]);

  const handleLanguageChange = (lang: SupportedLanguage) => {
    setHasUserChangedLanguage(true);
    setStoreLanguage(lang);
  };

  const handleNewDiagnosis = () => {
    if (loadState.status === 'ready' && !loadState.data.persisted) {
      clearLatestDiagnosis();
    }
    navigate('/crop-doctor');
  };

  if (loadState.status === 'loading') {
    return (
      <div className="space-y-4">
        <Card>
          <div className="flex items-center justify-center py-6">
            <Spinner label={t('diagnosisResult.states.loading')} />
          </div>
          <div className="mt-4 space-y-3">
            <div className="h-5 w-2/3 rounded bg-surface-muted" />
            <div className="h-4 w-1/2 rounded bg-surface-muted" />
            <div className="h-24 w-full rounded bg-surface-muted" />
          </div>
        </Card>
      </div>
    );
  }

  if (loadState.status !== 'ready') {
    const errorConfig = {
      guest_missing: {
        variant: 'warning' as const,
        title: t('diagnosisResult.states.guestMissingTitle'),
        message: t('diagnosisResult.states.guestMissingMessage'),
        canRetry: false,
      },
      not_found: {
        variant: 'warning' as const,
        title: t('diagnosisResult.states.notFoundTitle'),
        message: t('diagnosisResult.states.notFoundMessage'),
        canRetry: false,
      },
      unauthorized: {
        variant: 'error' as const,
        title: t('diagnosisResult.states.unauthorizedTitle'),
        message: t('diagnosisResult.states.unauthorizedMessage'),
        canRetry: false,
      },
      invalid: {
        variant: 'error' as const,
        title: t('diagnosisResult.states.invalidTitle'),
        message: t('diagnosisResult.states.invalidMessage'),
        canRetry: false,
      },
      network_error: {
        variant: 'error' as const,
        title: t('diagnosisResult.states.networkTitle'),
        message:
          loadState.status === 'network_error' && loadState.message
            ? loadState.message
            : t('diagnosisResult.states.networkMessage'),
        canRetry: true,
      },
    }[loadState.status];

    return (
      <Card className="space-y-4">
        <Alert variant={errorConfig.variant} title={errorConfig.title}>
          {errorConfig.message}
        </Alert>
        <div className="flex flex-col gap-2 sm:flex-row">
          {errorConfig.canRetry && (
            <Button
              variant="primary"
              onClick={() => void fetchSavedDiagnosis(diagnosisId)}
            >
              {t('diagnosisResult.actions.retry')}
            </Button>
          )}
          <Button variant="secondary" onClick={handleNewDiagnosis}>
            {t('diagnosisResult.actions.newDiagnosis')}
          </Button>
          <Button variant="outline" onClick={() => navigate('/')}>
            {t('diagnosisResult.actions.backToDashboard')}
          </Button>
        </div>
      </Card>
    );
  }

  const diagnosis = loadState.data;
  const result = diagnosis.result;
  const confidencePct = Math.min(100, Math.max(0, Math.round(result.confidence * 100)));

  const confidenceBand =
    confidencePct >= 80 ? 'high' : confidencePct >= 55 ? 'medium' : 'low';
  const confidenceBandLabel =
    confidenceBand === 'high'
      ? t('diagnosisResult.confidence.bandHigh')
      : confidenceBand === 'medium'
        ? t('diagnosisResult.confidence.bandMedium')
        : t('diagnosisResult.confidence.bandLow');

  const categoryKey = KNOWN_CATEGORIES.has(result.category)
    ? result.category
    : 'unknown';
  const severityKey = KNOWN_LEVELS.has(result.severity) ? result.severity : 'unknown';
  const spreadKey = KNOWN_LEVELS.has(result.spread_risk)
    ? result.spread_risk
    : 'unknown';

  const showExpertWarning =
    result.category === 'unclear' ||
    confidencePct < 55 ||
    result.needs_expert_referral ||
    result.severity === 'high';

  const visibleSymptoms = Array.isArray(result.visible_symptoms)
    ? result.visible_symptoms
    : [];
  const likelyCauses = Array.isArray(result.likely_causes) ? result.likely_causes : [];
  const alternatives = Array.isArray(result.top_alternatives)
    ? result.top_alternatives
    : [];
  const organicTreatments = Array.isArray(result.organic_treatments)
    ? result.organic_treatments
    : [];
  const preventiveMeasures = Array.isArray(result.preventive_measures)
    ? result.preventive_measures
    : [];

  const activeLanguage = (
    ['en', 'hi', 'raj'].includes(i18n.language) ? i18n.language : 'en'
  ) as SupportedLanguage;

  const speechParts = [
    `${t('diagnosisResult.summaryHeading')}: ${result.condition_name}.`,
    `${t('diagnosisResult.affectedCrop')}: ${result.affected_crop || diagnosis.crop_name}.`,
    `${t('diagnosisResult.categoryLabel')}: ${t(`diagnosisResult.categories.${categoryKey}`)}.`,
    `${t('diagnosisResult.severityLabel')}: ${t(`diagnosisResult.levels.${severityKey}`)}.`,
    visibleSymptoms.length > 0
      ? `${t('diagnosisResult.symptomsHeading')}: ${visibleSymptoms.join('. ')}.`
      : '',
    likelyCauses.length > 0
      ? `${t('diagnosisResult.causesHeading')}: ${likelyCauses.join('. ')}.`
      : '',
    organicTreatments.length > 0
      ? `${t('diagnosisResult.treatments.organicTitle')}: ${organicTreatments.join('. ')}.`
      : '',
    preventiveMeasures.length > 0
      ? `${t('diagnosisResult.treatments.preventionTitle')}: ${preventiveMeasures.join('. ')}.`
      : '',
    t('diagnosisResult.disclaimerText'),
  ].filter(Boolean);
  const speechText = speechParts.join(' ');

  return (
    <div className="space-y-6 text-base">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold text-ink-primary sm:text-2xl">
            {t('diagnosisResult.pageTitle')}
          </h1>
          <p className="mt-1 text-sm text-ink-secondary">
            {t('diagnosisResult.pageSubtitle')}
          </p>
        </div>

        <div className="w-full sm:w-64 print:hidden">
          <Select
            label={t('diagnosisResult.languageLabel')}
            options={UI_LANGUAGE_OPTIONS}
            value={activeLanguage}
            onChange={(e) => handleLanguageChange(e.target.value as SupportedLanguage)}
          />
        </div>
      </div>

      {showExpertWarning && (
        <Alert variant="warning" title={t('diagnosisResult.expertWarningTitle')}>
          <p>{t('diagnosisResult.expertWarningMessage')}</p>
          {result.referral_reason && (
            <p className="mt-1.5 font-medium">
              {t('diagnosisResult.expertReasonPrefix')} {result.referral_reason}
            </p>
          )}
        </Alert>
      )}

      <TextToSpeech text={speechText} language={activeLanguage} />

      {/* A. Diagnosis Summary */}
      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-forest-700">
              {t('diagnosisResult.summaryHeading')}
            </p>
            <CardTitle className="mt-1 text-lg sm:text-xl">
              {result.condition_name}
            </CardTitle>
            {result.scientific_name && (
              <CardDescription className="italic">
                {t('diagnosisResult.scientificName')}: {result.scientific_name}
              </CardDescription>
            )}
          </div>

          <div className="flex flex-wrap gap-2">
            <Badge variant={result.category === 'unclear' ? 'warning' : 'success'}>
              {t(`diagnosisResult.categories.${categoryKey}`)}
            </Badge>
            <Badge variant={diagnosis.persisted ? 'success' : 'warning'}>
              {diagnosis.persisted
                ? t('diagnosisResult.statusSaved')
                : t('diagnosisResult.statusGuest')}
            </Badge>
          </div>
        </CardHeader>

        <dl className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <div className="rounded-md border border-border-subtle p-3">
            <dt className="text-xs font-medium uppercase tracking-wide text-ink-muted">
              {t('diagnosisResult.affectedCrop')}
            </dt>
            <dd className="mt-1 font-medium text-ink-primary">
              {result.affected_crop || diagnosis.crop_name}
            </dd>
          </div>

          <div className="rounded-md border border-border-subtle p-3">
            <dt className="text-xs font-medium uppercase tracking-wide text-ink-muted">
              {t('diagnosisResult.categoryLabel')}
            </dt>
            <dd className="mt-1 font-medium text-ink-primary">
              {t(`diagnosisResult.categories.${categoryKey}`)}
            </dd>
          </div>

          <div className="rounded-md border border-border-subtle p-3">
            <dt className="text-xs font-medium uppercase tracking-wide text-ink-muted">
              {t('diagnosisResult.assessedOn')}
            </dt>
            <dd className="mt-1 text-sm font-medium text-ink-primary">
              {new Date(diagnosis.created_at).toLocaleString()}
            </dd>
          </div>

          {diagnosis.growth_stage && (
            <div className="rounded-md border border-border-subtle p-3">
              <dt className="text-xs font-medium uppercase tracking-wide text-ink-muted">
                {t('diagnosisResult.growthStage')}
              </dt>
              <dd className="mt-1 font-medium text-ink-primary">
                {diagnosis.growth_stage}
              </dd>
            </div>
          )}

          {diagnosis.district && (
            <div className="rounded-md border border-border-subtle p-3">
              <dt className="text-xs font-medium uppercase tracking-wide text-ink-muted">
                {t('diagnosisResult.district')}
              </dt>
              <dd className="mt-1 font-medium text-ink-primary">{diagnosis.district}</dd>
            </div>
          )}

          {diagnosis.symptoms_reported && (
            <div className="rounded-md border border-border-subtle p-3 sm:col-span-2 lg:col-span-3">
              <dt className="text-xs font-medium uppercase tracking-wide text-ink-muted">
                {t('diagnosisResult.reportedSymptoms')}
              </dt>
              <dd className="mt-1 text-sm text-ink-secondary">
                {diagnosis.symptoms_reported}
              </dd>
            </div>
          )}
        </dl>
      </Card>

      {/* B & F. Confidence Indicator + Severity and Spread Risk */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>{t('diagnosisResult.confidence.heading')}</CardTitle>
            <CardDescription>{t('diagnosisResult.confidence.note')}</CardDescription>
          </CardHeader>

          <div className="mt-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-lg font-semibold text-ink-primary">
                {confidencePct}%
              </span>
              <Badge
                variant={
                  confidenceBand === 'high'
                    ? 'success'
                    : confidenceBand === 'medium'
                      ? 'warning'
                      : 'danger'
                }
              >
                {confidenceBandLabel}
              </Badge>
            </div>

            <div
              role="progressbar"
              aria-valuenow={confidencePct}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label={t('diagnosisResult.confidence.heading')}
              className="h-3 w-full overflow-hidden rounded-full border border-border-subtle bg-surface-muted"
            >
              <div
                className={
                  confidenceBand === 'high'
                    ? 'h-full bg-forest-700'
                    : confidenceBand === 'medium'
                      ? 'h-full bg-amber-600'
                      : 'h-full bg-red-600'
                }
                style={{ width: `${confidencePct}%` }}
              />
            </div>

            {confidenceBand === 'low' && (
              <Alert variant="warning">
                {t('diagnosisResult.confidence.lowWarning')}
              </Alert>
            )}

            {result.category === 'unclear' && (
              <Alert variant="warning">
                {t('diagnosisResult.confidence.unclearWarning')}
              </Alert>
            )}
          </div>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>{t('diagnosisResult.severityHeading')}</CardTitle>
          </CardHeader>
          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="rounded-md border border-border-subtle p-3.5">
              <p className="text-xs font-medium uppercase tracking-wide text-ink-muted">
                {t('diagnosisResult.severityLabel')}
              </p>
              <div className="mt-2">
                <Badge variant={levelBadgeVariant(severityKey)}>
                  {t(`diagnosisResult.levels.${severityKey}`)}
                </Badge>
              </div>
            </div>

            <div className="rounded-md border border-border-subtle p-3.5">
              <p className="text-xs font-medium uppercase tracking-wide text-ink-muted">
                {t('diagnosisResult.spreadRiskLabel')}
              </p>
              <div className="mt-2">
                <Badge variant={levelBadgeVariant(spreadKey)}>
                  {t(`diagnosisResult.levels.${spreadKey}`)}
                </Badge>
              </div>
            </div>
          </div>
        </Card>
      </div>

      {/* C & D. Visible Symptoms vs Possible Causes */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>{t('diagnosisResult.symptomsHeading')}</CardTitle>
            <CardDescription>{t('diagnosisResult.symptomsCaption')}</CardDescription>
          </CardHeader>
          <div className="mt-4">
            {visibleSymptoms.length > 0 ? (
              <ul className="list-disc space-y-2 pl-5 text-ink-primary">
                {visibleSymptoms.map((symptom) => (
                  <li key={symptom}>{symptom}</li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-ink-muted">{t('diagnosisResult.noSymptoms')}</p>
            )}
          </div>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>{t('diagnosisResult.causesHeading')}</CardTitle>
            <CardDescription>{t('diagnosisResult.causesCaption')}</CardDescription>
          </CardHeader>
          <div className="mt-4">
            {likelyCauses.length > 0 ? (
              <ul className="list-disc space-y-2 pl-5 text-ink-primary">
                {likelyCauses.map((cause) => (
                  <li key={cause}>{cause}</li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-ink-muted">{t('diagnosisResult.noCauses')}</p>
            )}
          </div>
        </Card>
      </div>

      {/* E. Alternative Diagnoses (hidden when empty) */}
      {alternatives.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>{t('diagnosisResult.alternativesHeading')}</CardTitle>
            <CardDescription>{t('diagnosisResult.alternativesCaption')}</CardDescription>
          </CardHeader>
          <div className="mt-4 space-y-3">
            {alternatives.map((alt) => (
              <div
                key={`${alt.condition_name}-${alt.reason}`}
                className="rounded-md border border-border-subtle bg-surface-page p-3.5"
              >
                <p className="font-semibold text-ink-primary">{alt.condition_name}</p>
                {alt.reason && (
                  <p className="mt-1 text-sm text-ink-secondary">{alt.reason}</p>
                )}
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* 6. Database-Driven Treatment & Safety Guidance */}
      <TreatmentSection diagnosis={diagnosis} />

      {/* 7. Diagnosis-Based Marketplace Recommendations */}
      <DiagnosisMarketplaceSection diagnosis={diagnosis} />

      {/* H. AI Disclaimer */}
      <Alert variant="info" title={t('diagnosisResult.disclaimerTitle')}>
        {t('diagnosisResult.disclaimerText')}
      </Alert>

      {/* 6. User Actions */}
      <Card padding="sm" className="print:hidden">
        <div className="flex flex-col gap-3">
          <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
            <Button variant="primary" onClick={handleNewDiagnosis}>
              {t('diagnosisResult.actions.newDiagnosis')}
            </Button>
            <Button variant="outline" onClick={() => navigate('/')}>
              {t('diagnosisResult.actions.backToDashboard')}
            </Button>
            <Button variant="secondary" onClick={() => window.print()}>
              {t('diagnosisResult.actions.printDiagnosis')}
            </Button>
            <Button variant="outline" onClick={() => navigate('/history')}>
              {t('diagnosisResult.actions.viewHistory')}
            </Button>
          </div>
        </div>
      </Card>
    </div>
  );
}
