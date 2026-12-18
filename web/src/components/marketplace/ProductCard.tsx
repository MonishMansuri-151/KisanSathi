import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { Badge, Button, Card } from '../ui';
import { useMarketplaceStore } from '../../stores/marketplaceStore';
import { useOfflineStore } from '../../stores/offlineStore';
import type { MarketplaceProductSummary } from '../../types/marketplace';
import { buildAmazonSearchUrl } from '../../utils/marketplaceLinks';

export interface ProductCardProps {
  product: MarketplaceProductSummary;
}

const KNOWN_STOCK = new Set(['in_stock', 'out_of_stock', 'limited', 'unknown']);

export function ProductCard({ product }: ProductCardProps) {
  const { t } = useTranslation();
  const isOnline = useOfflineStore((s) => s.isOnline);
  const compareIds = useMarketplaceStore((s) => s.compareIds);
  const toggleCompareId = useMarketplaceStore((s) => s.toggleCompareId);

  const amazonUrl = buildAmazonSearchUrl({
    name: product.name,
    activeIngredients: product.active_ingredients,
    isDemo: product.is_demo,
  });

  const isSelectedForCompare = compareIds.includes(product.id);
  const stockKey =
    product.stock_status && KNOWN_STOCK.has(product.stock_status)
      ? product.stock_status
      : 'unknown';

  return (
    <Card padding="sm" className="flex h-full flex-col justify-between gap-4">
      <div className="space-y-3">
        <div className="flex h-36 w-full items-center justify-center overflow-hidden rounded-md border border-border-subtle bg-surface-page">
          {product.image_url ? (
            <img
              src={product.image_url}
              alt={product.name}
              className="h-full w-full object-contain p-1"
            />
          ) : (
            <span className="px-3 text-center text-xs font-medium text-ink-muted">
              {t(`marketplace.categories.${product.category}`, {
                defaultValue: product.category_label,
              })}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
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

        <div>
          <h3 className="text-base font-semibold text-ink-primary">{product.name}</h3>
          {product.brand && (
            <p className="mt-0.5 text-xs font-medium text-ink-secondary">
              {product.brand}
            </p>
          )}
        </div>

        <div className="space-y-1 text-sm">
          {product.lowest_price !== null ? (
            <p className="font-semibold text-forest-700">
              {product.currency ?? 'INR'} {product.lowest_price.toFixed(2)}
            </p>
          ) : (
            <p className="text-xs text-ink-muted">{t('marketplace.priceUnavailable')}</p>
          )}

          {product.primary_seller_name ? (
            <div className="flex flex-wrap items-center gap-1.5 text-xs text-ink-secondary">
              <span>{product.primary_seller_name}</span>
              {product.primary_seller_verification_status === 'verified' && (
                <Badge variant="success">{t('marketplace.verifiedSeller')}</Badge>
              )}
            </div>
          ) : (
            <p className="text-xs text-ink-muted">{t('marketplace.noVerifiedSeller')}</p>
          )}

          {product.stock_status && (
            <p className="text-xs text-ink-secondary">
              {t('marketplace.availabilityLabel')}:{' '}
              {t(`marketplace.stock.${stockKey}`)}
            </p>
          )}
        </div>
      </div>

      <div className="space-y-2 border-t border-border-subtle pt-3">
        <div className="flex flex-col gap-2 sm:flex-row">
          <Link to={`/marketplace/products/${product.id}`} className="flex-1">
            <Button variant="primary" size="sm" fullWidth>
              {t('marketplace.viewDetails')}
            </Button>
          </Link>
          <Button
            variant={isSelectedForCompare ? 'secondary' : 'outline'}
            size="sm"
            onClick={() => toggleCompareId(product.id)}
            aria-pressed={isSelectedForCompare}
          >
            {isSelectedForCompare
              ? t('marketplace.addedToCompare')
              : t('marketplace.addToCompare')}
          </Button>
        </div>

        {isOnline && (
          <a
            href={amazonUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="block"
          >
            <Button variant="outline" size="sm" fullWidth>
              {t('marketplace.searchOnAmazon')} ↗
            </Button>
          </a>
        )}
      </div>
    </Card>
  );
}
