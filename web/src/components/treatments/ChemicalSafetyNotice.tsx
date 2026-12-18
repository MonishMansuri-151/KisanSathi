import { useTranslation } from 'react-i18next';
import { useOfflineStore } from '../../stores/offlineStore';
import { buildAmazonSearchUrl } from '../../utils/marketplaceLinks';
import {
  Alert,
  Badge,
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
} from '../ui';

export interface ChemicalSafetyNoticeProps {
  safetyNotice: string;
  activeIngredientHints: string[];
}

export function ChemicalSafetyNotice({
  safetyNotice,
  activeIngredientHints,
}: ChemicalSafetyNoticeProps) {
  const { t } = useTranslation();
  const isOnline = useOfflineStore((s) => s.isOnline);

  return (
    <Card>
      <CardHeader className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <CardTitle>{t('diagnosisResult.treatments.chemicalTitle')}</CardTitle>
          <CardDescription>
            {t('diagnosisResult.treatments.chemicalHintsNote')}
          </CardDescription>
        </div>
        <Badge variant="warning">{t('marketplace.verifyLabelBadge')}</Badge>
      </CardHeader>

      <div className="mt-4 space-y-3">
        <Alert variant="warning">
          {safetyNotice || t('diagnosisResult.treatments.chemicalNoticeDefault')}
        </Alert>

        {activeIngredientHints.length > 0 && (
          <div className="rounded-md border border-border-subtle bg-surface-page p-3.5">
            <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
              {t('diagnosisResult.treatments.chemicalHintsTitle')}
            </p>
            <div className="mt-2 flex flex-wrap gap-2">
              {activeIngredientHints.map((hint) => (
                <div
                  key={hint}
                  className="inline-flex items-center gap-2 rounded-md border border-border-subtle bg-surface-card px-2.5 py-1.5"
                >
                  <Badge variant="neutral">{hint}</Badge>
                  {isOnline && (
                    <a
                      href={buildAmazonSearchUrl({ name: `${hint} agriculture` })}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-xs font-medium text-forest-700 hover:underline print:hidden"
                    >
                      {t('marketplace.searchOnAmazon')} ↗
                    </a>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </Card>
  );
}
