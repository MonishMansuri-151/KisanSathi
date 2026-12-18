import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { ProductCard } from '../components/marketplace/ProductCard';
import {
  Alert,
  Button,
  Card,
  EmptyState,
  Input,
  Select,
  Spinner,
} from '../components/ui';
import { productCacheTable } from '../db';
import { ApiClientError } from '../services/apiClient';
import { marketplaceApiService } from '../services/marketplaceApiService';
import {
  MAX_COMPARE_PRODUCTS,
  useMarketplaceStore,
} from '../stores/marketplaceStore';
import type {
  MarketplaceProductListResponse,
  MarketplaceSort,
} from '../types/marketplace';

type LoadState =
  | { status: 'loading' }
  | {
      status: 'ready';
      data: MarketplaceProductListResponse;
      isCached?: boolean;
      cachedAt?: string | null;
    }
  | { status: 'error'; message: string };

const CATEGORY_KEYS = [
  'fungicides',
  'insecticides',
  'herbicides',
  'bio_pesticides',
  'organic_inputs',
  'fertilizers',
  'micronutrients',
  'plant_growth_products',
  'other_agricultural_inputs',
] as const;

export function MarketplacePage() {
  const { t } = useTranslation();

  const compareIds = useMarketplaceStore((s) => s.compareIds);
  const compareLimitMessage = useMarketplaceStore((s) => s.compareLimitMessage);
  const clearCompare = useMarketplaceStore((s) => s.clearCompare);

  const [searchInput, setSearchInput] = useState('');
  const [categoryInput, setCategoryInput] = useState('');
  const [cropInput, setCropInput] = useState('');
  const [conditionInput, setConditionInput] = useState('');
  const [sortInput, setSortInput] = useState<MarketplaceSort>('name_asc');

  const [appliedFilters, setAppliedFilters] = useState<{
    search: string;
    category: string;
    crop: string;
    condition: string;
    sort: MarketplaceSort;
    page: number;
  }>({
    search: '',
    category: '',
    crop: '',
    condition: '',
    sort: 'name_asc',
    page: 1,
  });

  const [state, setState] = useState<LoadState>({ status: 'loading' });

  const loadProducts = useCallback(
    async (signal?: AbortSignal) => {
      setState({ status: 'loading' });
      try {
        const data = await marketplaceApiService.listProducts(
          {
            search: appliedFilters.search,
            category: appliedFilters.category,
            crop: appliedFilters.crop,
            condition: appliedFilters.condition,
            sort: appliedFilters.sort,
            page: appliedFilters.page,
            page_size: 12,
          },
          signal
        );
        try {
          await productCacheTable.cacheProductList(data.items);
        } catch {
          // Non-fatal if IndexedDB quota is full.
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
            const cached = await productCacheTable.getCachedProductList({
              search: appliedFilters.search,
              category: appliedFilters.category,
              crop: appliedFilters.crop,
              condition: appliedFilters.condition,
              page: appliedFilters.page,
              page_size: 12,
            });
            if (cached.response.items.length > 0 && !signal?.aborted) {
              setState({
                status: 'ready',
                data: cached.response,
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
    [appliedFilters, t]
  );

  useEffect(() => {
    const controller = new AbortController();
    void loadProducts(controller.signal);
    return () => controller.abort();
  }, [loadProducts]);

  const handleFilterSubmit = (e: FormEvent) => {
    e.preventDefault();
    setAppliedFilters({
      search: searchInput,
      category: categoryInput,
      crop: cropInput,
      condition: conditionInput,
      sort: sortInput,
      page: 1,
    });
  };

  const handleReset = () => {
    setSearchInput('');
    setCategoryInput('');
    setCropInput('');
    setConditionInput('');
    setSortInput('name_asc');
    setAppliedFilters({
      search: '',
      category: '',
      crop: '',
      condition: '',
      sort: 'name_asc',
      page: 1,
    });
  };

  const categoryOptions = [
    { value: '', label: t('marketplace.allCategories') },
    ...CATEGORY_KEYS.map((key) => ({
      value: key,
      label: t(`marketplace.categories.${key}`),
    })),
  ];

  const sortOptions = [
    { value: 'name_asc', label: t('marketplace.sortNameAsc') },
    { value: 'name_desc', label: t('marketplace.sortNameDesc') },
    { value: 'price_asc', label: t('marketplace.sortPriceAsc') },
    { value: 'price_desc', label: t('marketplace.sortPriceDesc') },
    { value: 'newest', label: t('marketplace.sortNewest') },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold text-ink-primary sm:text-2xl">
            {t('marketplace.pageTitle')}
          </h1>
          <p className="mt-1 text-sm text-ink-secondary">
            {t('marketplace.pageSubtitle')}
          </p>
        </div>

        <Link to="/marketplace/compare" className="w-full sm:w-auto">
          <Button variant="outline" fullWidth className="sm:w-auto">
            {t('marketplace.compareSelected')} ({compareIds.length}/{MAX_COMPARE_PRODUCTS})
          </Button>
        </Link>
      </div>

      {compareLimitMessage && (
        <Alert variant="warning">{compareLimitMessage}</Alert>
      )}

      {compareIds.length > 0 && (
        <Card padding="sm" className="bg-forest-50">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm font-medium text-forest-800">
              {t('marketplace.compareSelected')}: {compareIds.length}/
              {MAX_COMPARE_PRODUCTS}
            </p>
            <div className="flex gap-2">
              <Link to="/marketplace/compare">
                <Button variant="primary" size="sm">
                  {t('marketplace.compareSelected')}
                </Button>
              </Link>
              <Button variant="outline" size="sm" onClick={clearCompare}>
                {t('marketplace.clearCompare')}
              </Button>
            </div>
          </div>
        </Card>
      )}

      <Card>
        <form onSubmit={handleFilterSubmit} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <Input
              label={t('marketplace.searchLabel')}
              placeholder={t('marketplace.searchPlaceholder')}
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
            />

            <Select
              label={t('marketplace.categoryLabel')}
              options={categoryOptions}
              value={categoryInput}
              onChange={(e) => setCategoryInput(e.target.value)}
            />

            <Select
              label={t('marketplace.sortLabel')}
              options={sortOptions}
              value={sortInput}
              onChange={(e) => setSortInput(e.target.value as MarketplaceSort)}
            />

            <Input
              label={t('marketplace.cropLabel')}
              placeholder={t('marketplace.cropPlaceholder')}
              value={cropInput}
              onChange={(e) => setCropInput(e.target.value)}
            />

            <Input
              label={t('marketplace.conditionLabel')}
              placeholder={t('marketplace.conditionPlaceholder')}
              value={conditionInput}
              onChange={(e) => setConditionInput(e.target.value)}
            />
          </div>

          <div className="flex flex-col gap-2 sm:flex-row">
            <Button type="submit" variant="primary">
              {t('marketplace.applyFilters')}
            </Button>
            <Button type="button" variant="outline" onClick={handleReset}>
              {t('marketplace.resetFilters')}
            </Button>
          </div>
        </form>
      </Card>

      {state.status === 'loading' && (
        <Card>
          <div className="flex justify-center py-6">
            <Spinner label={t('marketplace.loadingProducts')} />
          </div>
        </Card>
      )}

      {state.status === 'error' && (
        <Card className="space-y-3">
          <Alert variant="error" title={t('marketplace.errorProducts')}>
            {state.message}
          </Alert>
          <Button variant="outline" onClick={() => void loadProducts()}>
            {t('diagnosisResult.actions.retry')}
          </Button>
        </Card>
      )}

      {state.status === 'ready' && (
        <>
          {state.isCached && (
            <Alert variant="warning" title={t('offline.cachedDataBadge')}>
              {t('offline.cachedMarketplaceNote', {
                time: state.cachedAt
                  ? new Date(state.cachedAt).toLocaleString()
                  : t('weather.unavailable'),
              })}
            </Alert>
          )}
          {state.data.items.length === 0 ? (
            <EmptyState
              title={t('marketplace.emptyTitle')}
              description={t('marketplace.emptyDescription')}
              action={
                <Button variant="secondary" onClick={handleReset}>
                  {t('marketplace.resetFilters')}
                </Button>
              }
            />
          ) : (
            <div className="space-y-6">
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
                {state.data.items.map((product) => (
                  <ProductCard key={product.id} product={product} />
                ))}
              </div>

              {state.data.total_pages > 1 && (
                <div className="flex items-center justify-between rounded-md border border-border-subtle bg-surface-card p-3">
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={state.data.page <= 1}
                    onClick={() =>
                      setAppliedFilters((prev) => ({
                        ...prev,
                        page: Math.max(1, prev.page - 1),
                      }))
                    }
                  >
                    {t('common.previous')}
                  </Button>
                  <span className="text-sm text-ink-secondary">
                    {t('common.pageOf', {
                      page: state.data.page,
                      total: state.data.total_pages,
                    })}
                  </span>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={state.data.page >= state.data.total_pages}
                    onClick={() =>
                      setAppliedFilters((prev) => ({
                        ...prev,
                        page: prev.page + 1,
                      }))
                    }
                  >
                    {t('common.next')}
                  </Button>
                </div>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
