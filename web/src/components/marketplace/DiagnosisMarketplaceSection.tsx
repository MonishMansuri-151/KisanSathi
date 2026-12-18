import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import {
  Alert,
  Badge,
  Button,
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
  EmptyState,
  Spinner,
} from '../ui';
import { ApiClientError } from '../../services/apiClient';
import { marketplaceApiService } from '../../services/marketplaceApiService';
import { useOfflineStore } from '../../stores/offlineStore';
import type { DiagnosisCreateResponse } from '../../types/diagnosis';
import type { MarketplaceRecommendationResponse } from '../../types/marketplace';
import { buildAmazonSearchUrl } from '../../utils/marketplaceLinks';
import { ProductCard } from './ProductCard';

type LoadState =
  | { status: 'loading' }
  | { status: 'ready'; data: MarketplaceRecommendationResponse }
  | { status: 'error'; message: string };

const CHEMICAL_CATEGORY_SET = new Set(['fungicides', 'insecticides', 'herbicides']);

export function DiagnosisMarketplaceSection({
  diagnosis,
}: {
  diagnosis: DiagnosisCreateResponse;
}) {
  const { t } = useTranslation();
  const isOnline = useOfflineStore((s) => s.isOnline);
  const [state, setState] = useState<LoadState>({ status: 'loading' });

  const fetchRecommendedProducts = useCallback(
    async (signal?: AbortSignal) => {
      setState({ status: 'loading' });
      try {
        const data =
          diagnosis.persisted && diagnosis.diagnosis_id
            ? await marketplaceApiService.getRecommendationsForDiagnosis(
                diagnosis.diagnosis_id,
                signal
              )
            : await marketplaceApiService.previewRecommendationsForGuest(
                diagnosis,
                signal
              );

        if (!signal?.aborted) {
          setState({ status: 'ready', data });
        }
      } catch (error) {
        if (signal?.aborted) return;
        const message =
          error instanceof ApiClientError
            ? error.message
            : t('marketplace.errorProducts');
        setState({ status: 'error', message });
      }
    },
    [diagnosis, t]
  );

  useEffect(() => {
    const controller = new AbortController();
    void fetchRecommendedProducts(controller.signal);
    return () => controller.abort();
  }, [fetchRecommendedProducts]);

  const chemicalHints = diagnosis.result.chemical_active_ingredients ?? [];

  return (
    <Card className="print:hidden">
      <CardHeader className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <CardTitle>{t('marketplace.diagnosisSectionTitle')}</CardTitle>
          <CardDescription>{t('marketplace.diagnosisSectionSubtitle')}</CardDescription>
        </div>
        <Link to="/marketplace">
          <Button variant="outline" size="sm">
            {t('marketplace.navLabel')}
          </Button>
        </Link>
      </CardHeader>

      <div className="mt-4 space-y-5">
        {state.status === 'loading' && (
          <Spinner label={t('marketplace.loadingProducts')} />
        )}

        {state.status === 'error' && (
          <div className="space-y-3">
            <Alert variant="error">{state.message}</Alert>
            <Button
              variant="outline"
              size="sm"
              onClick={() => void fetchRecommendedProducts()}
            >
              {t('diagnosisResult.actions.retry')}
            </Button>
          </div>
        )}

        {state.status === 'ready' && (() => {
          const organicItems = state.data.items.filter(
            (item) =>
              item.usage_type !== 'chemical' &&
              !CHEMICAL_CATEGORY_SET.has(item.category)
          );
          const chemicalItems = state.data.items.filter(
            (item) =>
              item.usage_type === 'chemical' ||
              CHEMICAL_CATEGORY_SET.has(item.category)
          );
          const showChemicalHintFallback =
            !state.data.chemicals_restricted &&
            chemicalItems.length === 0 &&
            chemicalHints.length > 0;

          return (
            <>
              {state.data.restriction_reason && (
                <Alert
                  variant={state.data.chemicals_restricted ? 'warning' : 'info'}
                >
                  {state.data.restriction_reason}
                </Alert>
              )}

              <Alert variant="info">{state.data.disclaimer}</Alert>

              {state.data.items.length === 0 && !showChemicalHintFallback ? (
                <EmptyState
                  title={t('marketplace.emptyTitle')}
                  description={t('marketplace.diagnosisEmpty')}
                />
              ) : (
                <div className="space-y-6">
                  {organicItems.length > 0 && (
                    <div className="space-y-3">
                      <div className="flex items-center gap-2">
                        <h3 className="text-sm font-semibold text-ink-primary">
                          {t('marketplace.organicGroupTitle')}
                        </h3>
                        <Badge variant="success">{organicItems.length}</Badge>
                      </div>
                      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
                        {organicItems.map((product) => (
                          <ProductCard key={product.id} product={product} />
                        ))}
                      </div>
                    </div>
                  )}

                  {chemicalItems.length > 0 && (
                    <div className="space-y-3">
                      <div className="flex items-center gap-2">
                        <h3 className="text-sm font-semibold text-ink-primary">
                          {t('marketplace.chemicalGroupTitle')}
                        </h3>
                        <Badge variant="neutral">{chemicalItems.length}</Badge>
                      </div>
                      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
                        {chemicalItems.map((product) => (
                          <ProductCard key={product.id} product={product} />
                        ))}
                      </div>
                    </div>
                  )}

                  {showChemicalHintFallback && (
                    <div className="space-y-3 rounded-md border border-border-subtle bg-surface-page p-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h3 className="text-sm font-semibold text-ink-primary">
                          {t('marketplace.chemicalGroupTitle')}
                        </h3>
                        <Badge variant="warning">
                          {t('marketplace.verifyLabelBadge')}
                        </Badge>
                      </div>
                      <p className="text-xs text-ink-secondary">
                        {t('marketplace.chemicalCatalogPendingNote')}
                      </p>
                      <div className="flex flex-wrap gap-2">
                        {chemicalHints.map((hint) => (
                          <div
                            key={hint}
                            className="inline-flex flex-wrap items-center gap-2 rounded-md border border-border-subtle bg-surface-card px-3 py-2"
                          >
                            <span className="text-xs font-semibold text-ink-primary">
                              {hint}
                            </span>
                            {isOnline && (
                              <a
                                href={buildAmazonSearchUrl({
                                  name: `${hint} ${diagnosis.crop_name} agriculture`,
                                })}
                                target="_blank"
                                rel="noopener noreferrer"
                              >
                                <Button variant="outline" size="sm">
                                  {t('marketplace.searchOnAmazon')} ↗
                                </Button>
                              </a>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </>
          );
        })()}
      </div>
    </Card>
  );
}
