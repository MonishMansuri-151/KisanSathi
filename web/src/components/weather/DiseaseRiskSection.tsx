import { useTranslation } from 'react-i18next';
import {
  Alert,
  Badge,
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
  type BadgeVariant,
} from '../ui';
import type { DiseaseRiskAssessment, DiseaseRiskLevel } from '../../types/weather';

export interface DiseaseRiskSectionProps {
  diseaseRisk: DiseaseRiskAssessment;
}

function riskBadgeVariant(level: DiseaseRiskLevel): BadgeVariant {
  if (level === 'low') return 'success';
  if (level === 'moderate') return 'warning';
  if (level === 'high') return 'danger';
  return 'neutral';
}

export function DiseaseRiskSection({ diseaseRisk }: DiseaseRiskSectionProps) {
  const { t } = useTranslation();

  return (
    <Card>
      <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <CardTitle>{t('weather.risk.heading')}</CardTitle>
          <CardDescription>
            {t('weather.risk.periodLabel')}: {diseaseRisk.forecast_period}
          </CardDescription>
        </div>
        <Badge variant={riskBadgeVariant(diseaseRisk.risk_level)}>
          {t(`weather.risk.levels.${diseaseRisk.risk_level}`)}
        </Badge>
      </CardHeader>

      <div className="mt-4 space-y-4">
        <Alert
          variant="warning"
          title={
            diseaseRisk.is_crop_specific && diseaseRisk.crop_selected
              ? diseaseRisk.crop_selected
              : t('weather.risk.generalLabelTitle')
          }
        >
          {t('weather.risk.generalNotice')}
        </Alert>

        <p className="text-sm text-ink-primary">{diseaseRisk.explanation}</p>

        {diseaseRisk.relevant_weather_factors.length > 0 && (
          <div className="space-y-2">
            <h3 className="text-sm font-semibold text-ink-primary">
              {t('weather.risk.factorsHeading')}
            </h3>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
              {diseaseRisk.relevant_weather_factors.map((item) => (
                <div
                  key={item.factor}
                  className="rounded-md border border-border-subtle bg-surface-page p-3"
                >
                  <p className="text-xs font-medium uppercase tracking-wide text-ink-muted">
                    {item.factor}
                  </p>
                  <p className="mt-1 text-sm font-semibold text-ink-primary">
                    {item.observed_value}
                  </p>
                  <p className="mt-1 text-xs text-ink-secondary">{item.note}</p>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="rounded-md border border-border-subtle bg-forest-50 p-3.5">
          <p className="text-xs font-semibold uppercase tracking-wide text-forest-800">
            {t('weather.risk.monitoringHeading')}
          </p>
          <p className="mt-1 text-sm text-ink-primary">
            {diseaseRisk.recommended_monitoring_action}
          </p>
        </div>

        <p className="text-xs text-ink-muted">
          <strong>{t('weather.risk.dataQualityLabel')}:</strong>{' '}
          {diseaseRisk.confidence_note}
        </p>
      </div>
    </Card>
  );
}
