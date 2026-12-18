import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import {
  Alert,
  Badge,
  Button,
  Card,
  EmptyState,
  Spinner,
} from '../components/ui';
import { ApiClientError } from '../services/apiClient';
import { marketplaceApiService } from '../services/marketplaceApiService';
import { useMarketplaceStore } from '../stores/marketplaceStore';
import type { MarketplaceCompareItem } from '../types/marketplace';

type CompareState =
  | { status: 'empty' }
  | { status: 'loading' }
  | { status: 'ready'; items: MarketplaceCompareItem[] }
  | { status: 'error'; message: string };

export function MarketplaceComparePage() {
  const { t } = useTranslation();
  const compareIds = useMarketplaceStore((s) => s.compareIds);
  const removeCompareId = useMarketplaceStore((s) => s.removeCompareId);
  const clearCompare = useMarketplaceStore((s) => s.clearCompare);

  const [state, setState] = useState<CompareState>(
    compareIds.length === 0 ? { status: 'empty' } : { status: 'loading' }
  );

  useEffect(() => {
    if (compareIds.length === 0) {
      setState({ status: 'empty' });
      return undefined;
    }

    const controller = new AbortController();
    setState({ status: 'loading' });

    marketplaceApiService
      .compareProducts(compareIds, controller.signal)
      .then((resp) => {
        if (!controller.signal.aborted) {
          setState({ status: 'ready', items: resp.items });
        }
      })
      .catch((error) => {
        if (controller.signal.aborted) return;
        const message =
          error instanceof ApiClientError
            ? error.message
            : t('marketplace.errorProducts');
        setState({ status: 'error', message });
      });

    return () => controller.abort();
  }, [compareIds, t]);

  const na = t('marketplace.notAvailable');

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold text-ink-primary sm:text-2xl">
            {t('marketplace.compareTitle')}
          </h1>
          <p className="mt-1 text-sm text-ink-secondary">
            {t('marketplace.compareSubtitle')}
          </p>
        </div>
        <div className="flex gap-2">
          <Link to="/marketplace">
            <Button variant="outline" size="sm">
              {t('marketplace.backToMarketplace')}
            </Button>
          </Link>
          {compareIds.length > 0 && (
            <Button variant="ghost" size="sm" onClick={clearCompare}>
              {t('marketplace.clearCompare')}
            </Button>
          )}
        </div>
      </div>

      {state.status === 'empty' && (
        <EmptyState
          title={t('marketplace.compareEmptyTitle')}
          description={t('marketplace.compareEmptyDescription')}
          action={
            <Link to="/marketplace">
              <Button variant="primary">{t('marketplace.backToMarketplace')}</Button>
            </Link>
          }
        />
      )}

      {state.status === 'loading' && (
        <Card>
          <div className="flex justify-center py-8">
            <Spinner label={t('marketplace.loadingProducts')} />
          </div>
        </Card>
      )}

      {state.status === 'error' && (
        <Alert variant="error" title={t('marketplace.errorProducts')}>
          {state.message}
        </Alert>
      )}

      {state.status === 'ready' && (
        <>
          {/* Mobile stacked comparison cards (zero horizontal overflow at 360px/390px) */}
          <div className="space-y-4 md:hidden">
            {state.items.map((item) => (
              <Card key={item.id} className="space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h2 className="font-semibold text-ink-primary">{item.name}</h2>
                    <p className="text-xs text-ink-secondary">{item.brand || na}</p>
                  </div>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => removeCompareId(item.id)}
                  >
                    {t('common.remove')}
                  </Button>
                </div>

                <dl className="grid grid-cols-1 gap-2 text-sm">
                  <div>
                    <dt className="text-xs text-ink-muted">{t('marketplace.categoryLabel')}</dt>
                    <dd>{item.category_label}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-ink-muted">{t('marketplace.activeIngredients')}</dt>
                    <dd>{item.active_ingredients.join(', ') || na}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-ink-muted">{t('marketplace.formulation')}</dt>
                    <dd>{item.formulation || na}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-ink-muted">{t('marketplace.supportedCrops')}</dt>
                    <dd>{item.supported_crops.join(', ') || na}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-ink-muted">{t('marketplace.approvedDosage')}</dt>
                    <dd>{item.approved_dosage || na}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-ink-muted">{t('marketplace.priceLabel')}</dt>
                    <dd>
                      {item.lowest_price !== null
                        ? `${item.currency ?? 'INR'} ${item.lowest_price.toFixed(2)}`
                        : na}
                    </dd>
                  </div>
                </dl>
              </Card>
            ))}
          </div>

          {/* Desktop/tablet side-by-side comparison table */}
          <Card padding="none" className="hidden overflow-hidden md:block">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-border-subtle bg-surface-page">
                  <th className="w-44 p-3.5 font-semibold text-ink-secondary">
                    {t('marketplace.attributeLabel')}
                  </th>
                  {state.items.map((item) => (
                    <th key={item.id} className="p-3.5 align-top">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <Link
                            to={`/marketplace/products/${item.id}`}
                            className="font-semibold text-forest-700 hover:underline"
                          >
                            {item.name}
                          </Link>
                          <div className="mt-1 flex flex-wrap gap-1">
                            {item.is_demo && (
                              <Badge variant="warning">{t('marketplace.demoBadge')}</Badge>
                            )}
                          </div>
                        </div>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => removeCompareId(item.id)}
                        >
                          &times;
                        </Button>
                      </div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-border-subtle">
                <tr>
                  <td className="p-3.5 font-medium text-ink-secondary">
                    {t('marketplace.brandLabel')}
                  </td>
                  {state.items.map((i) => (
                    <td key={i.id} className="p-3.5">{i.brand || na}</td>
                  ))}
                </tr>
                <tr>
                  <td className="p-3.5 font-medium text-ink-secondary">{t('marketplace.categoryLabel')}</td>
                  {state.items.map((i) => (
                    <td key={i.id} className="p-3.5">{i.category_label}</td>
                  ))}
                </tr>
                <tr>
                  <td className="p-3.5 font-medium text-ink-secondary">{t('marketplace.activeIngredients')}</td>
                  {state.items.map((i) => (
                    <td key={i.id} className="p-3.5">{i.active_ingredients.join(', ') || na}</td>
                  ))}
                </tr>
                <tr>
                  <td className="p-3.5 font-medium text-ink-secondary">{t('marketplace.formulation')}</td>
                  {state.items.map((i) => (
                    <td key={i.id} className="p-3.5">{i.formulation || na}</td>
                  ))}
                </tr>
                <tr>
                  <td className="p-3.5 font-medium text-ink-secondary">{t('marketplace.supportedCrops')}</td>
                  {state.items.map((i) => (
                    <td key={i.id} className="p-3.5">{i.supported_crops.join(', ') || na}</td>
                  ))}
                </tr>
                <tr>
                  <td className="p-3.5 font-medium text-ink-secondary">{t('marketplace.targetConditions')}</td>
                  {state.items.map((i) => (
                    <td key={i.id} className="p-3.5">{i.target_conditions.join(', ') || na}</td>
                  ))}
                </tr>
                <tr>
                  <td className="p-3.5 font-medium text-ink-secondary">
                    {t('marketplace.priceLabel')}
                  </td>
                  {state.items.map((i) => (
                    <td key={i.id} className="p-3.5">
                      {i.lowest_price !== null
                        ? `${i.currency ?? 'INR'} ${i.lowest_price.toFixed(2)}`
                        : na}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="p-3.5 font-medium text-ink-secondary">
                    {t('marketplace.sellerLabel')}
                  </td>
                  {state.items.map((i) => (
                    <td key={i.id} className="p-3.5">{i.seller_name || na}</td>
                  ))}
                </tr>
                <tr>
                  <td className="p-3.5 font-medium text-ink-secondary">{t('marketplace.approvedDosage')}</td>
                  {state.items.map((i) => (
                    <td key={i.id} className="p-3.5">{i.approved_dosage || na}</td>
                  ))}
                </tr>
                <tr>
                  <td className="p-3.5 font-medium text-ink-secondary">{t('marketplace.phi')}</td>
                  {state.items.map((i) => (
                    <td key={i.id} className="p-3.5">{i.pre_harvest_interval || na}</td>
                  ))}
                </tr>
              </tbody>
            </table>
          </Card>
        </>
      )}
    </div>
  );
}
