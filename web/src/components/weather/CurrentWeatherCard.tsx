import { useTranslation } from 'react-i18next';
import { Alert, Badge, Card, CardDescription, CardHeader, CardTitle } from '../ui';
import type { WeatherForecastResponse } from '../../types/weather';
import { formatWeatherDateTime } from './dateUtils';

export interface CurrentWeatherCardProps {
  data: WeatherForecastResponse;
}

export function CurrentWeatherCard({ data }: CurrentWeatherCardProps) {
  const { t, i18n } = useTranslation();
  const { current, units } = data;

  const conditionText = t(`weather.conditions.${current.condition_key}`, {
    defaultValue: current.condition_label,
  });

  const formatVal = (val: number | null, unit: string) =>
    val === null ? t('weather.unavailable') : `${val} ${unit}`;

  return (
    <div className="space-y-4">
      {data.warnings.length > 0 && (
        <Alert variant="warning" title={t('weather.warningsTitle')}>
          <ul className="list-disc space-y-1 pl-4">
            {data.warnings.map((warning) => (
              <li key={warning}>{warning}</li>
            ))}
          </ul>
        </Alert>
      )}

      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <CardTitle>{data.location_name}</CardTitle>
            <CardDescription>
              {t('weather.lastUpdated')}:{' '}
              {formatWeatherDateTime(data.fetched_at, i18n.language, data.timezone)} (
              {data.timezone})
            </CardDescription>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="success">{conditionText}</Badge>
            <Badge variant="neutral">
              {data.cache_hit ? t('weather.cachedBadge') : t('weather.liveBadge')}
            </Badge>
          </div>
        </CardHeader>

        <dl className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          <div className="rounded-md border border-border-subtle bg-surface-page p-3">
            <dt className="text-xs font-medium uppercase tracking-wide text-ink-muted">
              {t('weather.metrics.temperature')}
            </dt>
            <dd className="mt-1 text-lg font-semibold text-ink-primary">
              {formatVal(current.temperature_c, units.temperature)}
            </dd>
          </div>

          <div className="rounded-md border border-border-subtle bg-surface-page p-3">
            <dt className="text-xs font-medium uppercase tracking-wide text-ink-muted">
              {t('weather.metrics.humidity')}
            </dt>
            <dd className="mt-1 text-lg font-semibold text-ink-primary">
              {formatVal(current.relative_humidity_pct, units.humidity)}
            </dd>
          </div>

          <div className="rounded-md border border-border-subtle bg-surface-page p-3">
            <dt className="text-xs font-medium uppercase tracking-wide text-ink-muted">
              {t('weather.metrics.windSpeed')}
            </dt>
            <dd className="mt-1 text-lg font-semibold text-ink-primary">
              {formatVal(current.wind_speed_kmh, units.wind_speed)}
            </dd>
          </div>

          <div className="rounded-md border border-border-subtle bg-surface-page p-3">
            <dt className="text-xs font-medium uppercase tracking-wide text-ink-muted">
              {t('weather.metrics.windGusts')}
            </dt>
            <dd className="mt-1 text-lg font-semibold text-ink-primary">
              {formatVal(current.wind_gusts_kmh, units.wind_gusts)}
            </dd>
          </div>

          <div className="col-span-2 rounded-md border border-border-subtle bg-surface-page p-3 sm:col-span-1">
            <dt className="text-xs font-medium uppercase tracking-wide text-ink-muted">
              {t('weather.metrics.precipitation')}
            </dt>
            <dd className="mt-1 text-lg font-semibold text-ink-primary">
              {formatVal(current.precipitation_mm, units.precipitation)}
            </dd>
          </div>
        </dl>
      </Card>
    </div>
  );
}
