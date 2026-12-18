import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useParams } from 'react-router-dom';
import {
  Alert,
  Badge,
  Button,
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
  Spinner,
} from '../components/ui';
import { productCacheTable } from '../db';
import { ApiClientError } from '../services/apiClient';
import { marketplaceApiService } from '../services/marketplaceApiService';
import { useMarketplaceStore } from '../stores/marketplaceStore';
import { useOfflineStore } from '../stores/offlineStore';
import type { MarketplaceProductDetailResponse } from '../types/marketplace';
import { buildAmazonSearchUrl } from '../utils/marketplaceLinks';

type LoadState =
  | { status: 'loading' }
  | {
      status: 'ready';
      data: MarketplaceProductDetailResponse;
      isCached?: boolean;
      cachedAt?: string | null;
    }
  | { status: 'not_found' }
  | { status: 'error'; message: string };

export function ProductDetailPage() {
  const { productId = '' } = useParams<{ productId: string }>();
  const { t } = useTranslation();

  const isOnline = useOfflineStore((s) => s.isOnline);
  const compareIds = useMarketplaceStore((s) => s.compareIds);
  const toggleCompareId = useMarketplaceStore((s) => s.toggleCompareId);
  const isInCompare = compareIds.includes(productId);

  const [state, setState] = useState<LoadState>({ status: 'loading' });

  const loadDetail = useCallback(
    async (signal?: AbortSignal) => {
      setState({ status: 'loading' });
      try {
        const data = await marketplaceApiService.getProductDetail(productId, signal);
        try {
          await productCacheTable.cacheProductDetail(data);
        } catch {
          // Non-fatal if IndexedDB quota is full.
        }
        if (!signal?.aborted) {
          setState({ status: 'ready', data, isCached: false });
        }
      } catch (error) {
        if (signal?.aborted) return;
        if (error instanceof ApiClientError && error.status === 404) {
          setState({ status: 'not_found' });
          return;
        }
        const isConnectivityFailure =
          (typeof navigator !== 'undefined' && navigator.onLine === false) ||
          !(error instanceof ApiClientError && error.status >= 400);

        if (isConnectivityFailure) {
          try {
            const cached = await productCacheTable.getCachedProductDetail(productId);
            if (cached.detail && !signal?.aborted) {
              setState({
                status: 'ready',
                data: cached.detail,
                isCached: true,
                cachedAt: cached.cachedAt,
              });
              return;
            }
          } catch {
            // Ignore cache error and expose API error below.
          }
        }
        const message =
          error instanceof ApiClientError
            ? error.message
            : t('marketplace.errorProducts');
        setState({ status: 'error', message });
      }
    },
    [productId, t]
  );

  useEffect(() => {
    const controller = new AbortController();
    void loadDetail(controller.signal);
    return () => controller.abort();
  }, [loadDetail]);

  if (state.status === 'loading') {
    return (
      <Card>
        <div className="flex justify-center py-8">
          <Spinner label={t('marketplace.loadingProducts')} />
        </div>
      </Card>
    );
  }

  if (state.status === 'not_found') {
    return (
      <Card className="space-y-4">
        <Alert variant="warning" title={t('marketplace.emptyTitle')}>
          {t('marketplace.emptyDescription')}
        </Alert>
        <Link to="/marketplace">
          <Button variant="outline">{t('marketplace.backToMarketplace')}</Button>
        </Link>
      </Card>
    );
  }

  if (state.status === 'error') {
    return (
      <Card className="space-y-4">
        <Alert variant="error" title={t('marketplace.errorProducts')}>
          {state.message}
        </Alert>
        <div className="flex gap-2">
          <Button variant="primary" onClick={() => void loadDetail()}>
            {t('diagnosisResult.actions.retry')}
          </Button>
          <Link to="/marketplace">
            <Button variant="outline">{t('marketplace.backToMarketplace')}</Button>
          </Link>
        </div>
      </Card>
    );
  }

  const product = state.data;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <Link to="/marketplace">
          <Button variant="outline" size="sm">
            &larr; {t('marketplace.backToMarketplace')}
          </Button>
        </Link>
        <Button
          variant={isInCompare ? 'secondary' : 'outline'}
          size="sm"
          onClick={() => toggleCompareId(product.id)}
        >
          {isInCompare
            ? t('marketplace.addedToCompare')
            : t('marketplace.addToCompare')}
        </Button>
      </div>

      {state.isCached && (
        <Alert variant="warning" title={t('offline.cachedDataBadge')}>
          {t('offline.cachedMarketplaceNote', {
            time: state.cachedAt
              ? new Date(state.cachedAt).toLocaleString()
              : t('weather.unavailable'),
          })}
        </Alert>
      )}

      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-forest-700">
              {t('marketplace.detailTitle')}
            </p>
            <CardTitle className="mt-1 text-xl">{product.name}</CardTitle>
            {product.brand && <CardDescription>{product.brand}</CardDescription>}
          </div>
          <div className="flex flex-wrap gap-2">
            <Badge variant="neutral">
              {t(`marketplace.categories.${product.category}`, {
                defaultValue: product.category_label,
              })}
            </Badge>
            {product.is_demo && (
              <Badge variant="warning">{t('marketplace.demoBadge')}</Badge>
            )}
            {product.label_verified && (
              <Badge variant="success">{t('marketplace.labelVerifiedBadge')}</Badge>
            )}
          </div>
        </CardHeader>

        <div className="mt-4 space-y-4">
          {product.image_url && (
            <div className="flex h-48 w-full items-center justify-center overflow-hidden rounded-md border border-border-subtle bg-surface-page sm:h-56">
              <img
                src={product.image_url}
                alt={product.name}
                className="h-full w-full object-contain p-2"
              />
            </div>
          )}

          {product.description && (
            <p className="text-sm text-ink-secondary">{product.description}</p>
          )}

          <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="rounded-md border border-border-subtle p-3">
              <dt className="text-xs font-medium uppercase text-ink-muted">
                {t('marketplace.activeIngredients')}
              </dt>
              <dd className="mt-1 text-sm font-medium text-ink-primary">
                {product.active_ingredients.length > 0
                  ? product.active_ingredients.join(', ')
                  : t('marketplace.notAvailable')}
              </dd>
            </div>

            <div className="rounded-md border border-border-subtle p-3">
              <dt className="text-xs font-medium uppercase text-ink-muted">
                {t('marketplace.formulation')}
              </dt>
              <dd className="mt-1 text-sm font-medium text-ink-primary">
                {product.formulation || t('marketplace.notAvailable')}
              </dd>
            </div>

            <div className="rounded-md border border-border-subtle p-3">
              <dt className="text-xs font-medium uppercase text-ink-muted">
                {t('marketplace.supportedCrops')}
              </dt>
              <dd className="mt-1 text-sm font-medium text-ink-primary">
                {product.supported_crops.length > 0
                  ? product.supported_crops.join(', ')
                  : t('marketplace.notAvailable')}
              </dd>
            </div>

            <div className="rounded-md border border-border-subtle p-3">
              <dt className="text-xs font-medium uppercase text-ink-muted">
                {t('marketplace.targetConditions')}
              </dt>
              <dd className="mt-1 text-sm font-medium text-ink-primary">
                {product.target_conditions.length > 0
                  ? product.target_conditions.join(', ')
                  : t('marketplace.notAvailable')}
              </dd>
            </div>

            {product.registration_reference && (
              <div className="rounded-md border border-border-subtle p-3 sm:col-span-2">
                <dt className="text-xs font-medium uppercase text-ink-muted">
                  {t('marketplace.registrationRef')}
                </dt>
                <dd className="mt-1 text-sm font-medium text-ink-primary">
                  {product.registration_reference}
                </dd>
              </div>
            )}
          </dl>
        </div>
      </Card>

      {/* Verified Seller Listings */}
      <Card>
        <CardHeader>
          <CardTitle>{t('marketplace.sellersHeading')}</CardTitle>
        </CardHeader>

        <div className="mt-4 space-y-3">
          {product.listings.length === 0 ? (
            <p className="text-sm text-ink-muted">{t('marketplace.noListings')}</p>
          ) : (
            product.listings.map((listing) => (
              <div
                key={listing.id}
                className="flex flex-col gap-3 rounded-md border border-border-subtle bg-surface-page p-4 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-ink-primary">
                      {listing.seller.business_name}
                    </span>
                    <Badge variant="success">{t('marketplace.verifiedSeller')}</Badge>
                    {listing.seller.is_demo && (
                      <Badge variant="warning">{t('marketplace.demoBadge')}</Badge>
                    )}
                  </div>
                  <p className="text-xs text-ink-secondary">
                    {listing.seller.region} &middot; {listing.pack_size} {listing.unit}
                  </p>
                  <p className="text-sm font-semibold text-forest-700">
                    {listing.currency} {listing.price.toFixed(2)} &middot;{' '}
                    <span className="text-xs font-normal text-ink-secondary">
                      {t(`marketplace.stock.${listing.stock_status}`, {
                        defaultValue: listing.stock_status,
                      })}
                    </span>
                  </p>
                  {listing.seller.average_rating !== null && (
                    <p className="text-xs text-ink-secondary">
                      {t('marketplace.ratingSummary', {
                        rating: listing.seller.average_rating,
                        count: listing.seller.approved_review_count,
                      })}
                    </p>
                  )}
                </div>

                <div className="sm:text-right">
                  {!isOnline ? (
                    <div className="space-y-1">
                      <Button variant="outline" size="sm" disabled>
                        {t('offline.purchaseOfflineDisabled')}
                      </Button>
                      <p className="text-xs text-ink-muted">
                        {t('offline.purchaseRequiresInternet')}
                      </p>
                    </div>
                  ) : listing.purchase_url ? (
                    <a
                      href={listing.purchase_url}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      <Button variant="primary" size="sm">
                        {t('marketplace.buyFromSeller')}
                      </Button>
                    </a>
                  ) : (
                    <div className="space-y-1">
                      <Button variant="outline" size="sm" disabled>
                        {t('marketplace.noPurchaseUrl')}
                      </Button>
                      <p className="text-xs text-ink-muted">
                        {t('marketplace.noPurchaseUrlExplain')}
                      </p>
                    </div>
                  )}
                </div>
              </div>
            ))
          )}
        </div>

        {isOnline && (
          <div className="mt-4 flex flex-col gap-3 rounded-md border border-border-subtle bg-surface-page p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-1">
              <p className="text-sm font-semibold text-ink-primary">
                {t('marketplace.amazonSearchHeading')}
              </p>
              <p className="text-xs text-ink-secondary">
                {t('marketplace.amazonSearchNote')}
              </p>
            </div>
            <a
              href={buildAmazonSearchUrl({
                name: product.name,
                activeIngredients: product.active_ingredients,
                isDemo: product.is_demo,
              })}
              target="_blank"
              rel="noopener noreferrer"
              className="shrink-0"
            >
              <Button variant="outline" size="sm">
                {t('marketplace.searchOnAmazon')} ↗
              </Button>
            </a>
          </div>
        )}
      </Card>

      {/* Verified Product Label & Safety Panel */}
      <Card>
        <CardHeader>
          <CardTitle>{t('marketplace.labelSafetyHeading')}</CardTitle>
          <CardDescription>
            {t('marketplace.labelSourcePreservedNote')}
          </CardDescription>
        </CardHeader>

        <div className="mt-4 space-y-4">
          {product.verified_labels.length === 0 ? (
            <Alert variant="warning">
              {product.label_notice ||
                'Verified usage instructions are not currently available. Please consult the official product label and a qualified agricultural expert.'}
            </Alert>
          ) : (
            product.verified_labels.map((label) => (
              <div
                key={label.id}
                className="space-y-3 rounded-md border border-forest-700/20 bg-forest-50 p-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Badge variant="success">{t('marketplace.labelVerifiedBadge')}</Badge>
                  <span className="text-xs text-ink-secondary">
                    {t('marketplace.labelSource')}: {label.label_source}
                  </span>
                </div>

                <dl className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
                  <div>
                    <dt className="text-xs font-semibold uppercase text-ink-muted">
                      {t('marketplace.approvedDosage')}
                    </dt>
                    <dd className="mt-1 font-medium text-ink-primary">
                      {label.approved_dosage}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs font-semibold uppercase text-ink-muted">
                      {t('marketplace.applicationMethod')}
                    </dt>
                    <dd className="mt-1 text-ink-primary">{label.application_method}</dd>
                  </div>
                  {label.pre_harvest_interval && (
                    <div>
                      <dt className="text-xs font-semibold uppercase text-ink-muted">
                        {t('marketplace.phi')}
                      </dt>
                      <dd className="mt-1 text-ink-primary">
                        {label.pre_harvest_interval}
                      </dd>
                    </div>
                  )}
                  {label.re_entry_period && (
                    <div>
                      <dt className="text-xs font-semibold uppercase text-ink-muted">
                        {t('marketplace.reEntryPeriod')}
                      </dt>
                      <dd className="mt-1 text-ink-primary">{label.re_entry_period}</dd>
                    </div>
                  )}
                  {label.ppe_requirements && (
                    <div>
                      <dt className="text-xs font-semibold uppercase text-ink-muted">
                        {t('marketplace.ppe')}
                      </dt>
                      <dd className="mt-1 text-ink-primary">{label.ppe_requirements}</dd>
                    </div>
                  )}
                  {label.toxicity_information && (
                    <div>
                      <dt className="text-xs font-semibold uppercase text-ink-muted">
                        {t('marketplace.toxicity')}
                      </dt>
                      <dd className="mt-1 text-ink-primary">
                        {label.toxicity_information}
                      </dd>
                    </div>
                  )}
                  {label.antidote_information && (
                    <div className="sm:col-span-2">
                      <dt className="text-xs font-semibold uppercase text-ink-muted">
                        {t('marketplace.antidote')}
                      </dt>
                      <dd className="mt-1 text-ink-primary">
                        {label.antidote_information}
                      </dd>
                    </div>
                  )}
                </dl>

                {label.safety_precautions.length > 0 && (
                  <div>
                    <p className="text-xs font-semibold uppercase text-ink-muted">
                      {t('marketplace.safetyPrecautions')}
                    </p>
                    <ul className="mt-1 list-disc space-y-1 pl-5 text-sm text-ink-primary">
                      {label.safety_precautions.map((item) => (
                        <li key={item}>{item}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            ))
          )}
        </div>

        {isOnline && (
          <div className="mt-4 flex flex-col gap-3 rounded-md border border-border-subtle bg-surface-page p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-1">
              <p className="text-sm font-semibold text-ink-primary">
                {t('marketplace.amazonSearchHeading')}
              </p>
              <p className="text-xs text-ink-secondary">
                {t('marketplace.amazonSearchNote')}
              </p>
            </div>
            <a
              href={buildAmazonSearchUrl({
                name: product.name,
                activeIngredients: product.active_ingredients,
                isDemo: product.is_demo,
              })}
              target="_blank"
              rel="noopener noreferrer"
              className="shrink-0"
            >
              <Button variant="outline" size="sm">
                {t('marketplace.searchOnAmazon')} ↗
              </Button>
            </a>
          </div>
        )}
      </Card>
    </div>
  );
}
