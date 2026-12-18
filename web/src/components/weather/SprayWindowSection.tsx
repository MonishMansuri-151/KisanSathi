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
import type { SprayStatus, SprayWindowSummary, WeatherUnits } from '../../types/weather';
import { formatWeatherDateTime } from './dateUtils';

export interface SprayWindowSectionProps {
  sprayWindow: SprayWindowSummary;
  units: WeatherUnits;
  fetchedAt: string;
  timezone: string;
}

function sprayBadgeVariant(status: SprayStatus): BadgeVariant {
  if (status === 'favorable_weather') return 'success';
  if (status === 'caution') return 'warning';
  if (status === 'unfavorable_weather') return 'danger';
  return 'neutral';
}

export function SprayWindowSection({
  sprayWindow,
  units,
  fetchedAt,
  timezone,
}: SprayWindowSectionProps) {
  const { t, i18n } = useTranslation();

  const statusLabel = t(`weather.spray.statuses.${sprayWindow.current_status}`);
  const previewSlots = sprayWindow.slots.slice(0, 12);

  return (
    <Card>
      <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <CardTitle>{t('weather.spray.heading')}</CardTitle>
          <CardDescription>
            {t('weather.spray.subtitle')} &middot; {t('weather.lastUpdated')}:{' '}
            {formatWeatherDateTime(fetchedAt, i18n.language, timezone)}
          </CardDescription>
        </div>
        <Badge variant={sprayBadgeVariant(sprayWindow.current_status)}>
          {statusLabel}
        </Badge>
      </CardHeader>

      <div className="mt-4 space-y-4">
        <div className="rounded-md border border-border-subtle bg-surface-page p-3.5">
          <p className="text-sm font-medium text-ink-primary">
            {t(`weather.spray.summaryLines.${sprayWindow.current_status}`)}
          </p>
          {sprayWindow.current_reasons.length > 0 && (
            <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-ink-secondary">
              {sprayWindow.current_reasons.map((reason) => (
                <li key={reason}>{reason}</li>
              ))}
            </ul>
          )}
        </div>

        <Alert variant="info" title={t('weather.spray.noticeTitle')}>
          {t('weather.spray.permanentNotice')}
        </Alert>

        {previewSlots.length > 0 && (
          <div className="space-y-2">
            <h3 className="text-sm font-semibold text-ink-primary">
              {t('weather.spray.upcomingSlotsTitle')}
            </h3>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {previewSlots.map((slot) => (
                <div
                  key={slot.timestamp}
                  className="rounded-md border border-border-subtle bg-white p-3 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-ink-primary">
                      {formatWeatherDateTime(slot.timestamp, i18n.language, timezone, {
                        dateStyle: undefined,
                        weekday: 'short',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                    <Badge variant={sprayBadgeVariant(slot.status)}>
                      {t(`weather.spray.statuses.${slot.status}`)}
                    </Badge>
                  </div>

                  <div className="grid grid-cols-3 gap-2 text-xs text-ink-secondary">
                    <div>
                      <span className="block text-ink-muted">
                        {t('weather.metrics.windShort')}
                      </span>
                      <span className="font-medium text-ink-primary">
                        {slot.wind_speed_kmh !== null
                          ? `${slot.wind_speed_kmh} ${units.wind_speed}`
                          : t('weather.unavailable')}
                      </span>
                    </div>
                    <div>
                      <span className="block text-ink-muted">
                        {t('weather.metrics.rainProbShort')}
                      </span>
                      <span className="font-medium text-ink-primary">
                        {slot.precipitation_probability_pct !== null
                          ? `${slot.precipitation_probability_pct}%`
                          : t('weather.unavailable')}
                      </span>
                    </div>
                    <div>
                      <span className="block text-ink-muted">
                        {t('weather.metrics.tempShort')}
                      </span>
                      <span className="font-medium text-ink-primary">
                        {slot.temperature_c !== null
                          ? `${slot.temperature_c} ${units.temperature}`
                          : t('weather.unavailable')}
                      </span>
                    </div>
                  </div>

                  {slot.reasons.length > 0 && (
                    <p className="text-xs text-ink-secondary">{slot.reasons[0]}</p>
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
