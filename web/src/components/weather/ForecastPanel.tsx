import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Badge,
  Button,
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
} from '../ui';
import type {
  DailyWeatherPoint,
  HourlyWeatherPoint,
  WeatherUnits,
} from '../../types/weather';
import { formatWeatherDateTime } from './dateUtils';

export interface ForecastPanelProps {
  hourly: HourlyWeatherPoint[];
  daily: DailyWeatherPoint[];
  units: WeatherUnits;
  timezone: string;
}

export function ForecastPanel({
  hourly,
  daily,
  units,
  timezone,
}: ForecastPanelProps) {
  const { t, i18n } = useTranslation();
  const [activeTab, setActiveTab] = useState<'hourly' | 'daily'>('hourly');

  return (
    <Card>
      <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <CardTitle>{t('weather.forecast.heading')}</CardTitle>
          <CardDescription>{t('weather.forecast.subtitle')}</CardDescription>
        </div>

        <div className="flex gap-2">
          <Button
            type="button"
            variant={activeTab === 'hourly' ? 'primary' : 'outline'}
            size="sm"
            onClick={() => setActiveTab('hourly')}
          >
            {t('weather.forecast.hourlyTab', { count: hourly.length })}
          </Button>
          <Button
            type="button"
            variant={activeTab === 'daily' ? 'primary' : 'outline'}
            size="sm"
            onClick={() => setActiveTab('daily')}
          >
            {t('weather.forecast.dailyTab', { count: daily.length })}
          </Button>
        </div>
      </CardHeader>

      <div className="mt-4">
        {activeTab === 'hourly' && (
          hourly.length === 0 ? (
            <p className="text-sm text-ink-muted">{t('weather.forecast.noHourly')}</p>
          ) : (
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
              {hourly.slice(0, 24).map((point) => (
                <div
                  key={point.timestamp}
                  className="rounded-md border border-border-subtle bg-surface-page p-3 space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-ink-primary">
                      {formatWeatherDateTime(point.timestamp, i18n.language, timezone, {
                        dateStyle: undefined,
                        weekday: 'short',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                    <Badge variant="neutral">
                      {t(`weather.conditions.${point.condition_key}`, {
                        defaultValue: point.condition_label,
                      })}
                    </Badge>
                  </div>
                  <p className="text-base font-semibold text-ink-primary">
                    {point.temperature_c !== null
                      ? `${point.temperature_c} ${units.temperature}`
                      : t('weather.unavailable')}
                  </p>
                  <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-ink-secondary">
                    <span>
                      {t('weather.metrics.rainProbShort')}:{' '}
                      {point.precipitation_probability_pct !== null
                        ? `${point.precipitation_probability_pct}%`
                        : t('weather.unavailable')}
                    </span>
                    <span>
                      {t('weather.metrics.windShort')}:{' '}
                      {point.wind_speed_kmh !== null
                        ? `${point.wind_speed_kmh} ${units.wind_speed}`
                        : t('weather.unavailable')}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )
        )}

        {activeTab === 'daily' && (
          daily.length === 0 ? (
            <p className="text-sm text-ink-muted">{t('weather.forecast.noDaily')}</p>
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {daily.map((day) => (
                <div
                  key={day.date}
                  className="rounded-md border border-border-subtle bg-surface-page p-3 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-ink-primary">
                      {formatWeatherDateTime(`${day.date}T12:00:00`, i18n.language, timezone, {
                        timeStyle: undefined,
                        dateStyle: 'medium',
                      })}
                    </span>
                    <Badge variant="neutral">
                      {t(`weather.conditions.${day.condition_key}`, {
                        defaultValue: day.condition_label,
                      })}
                    </Badge>
                  </div>
                  <p className="text-sm font-medium text-ink-primary">
                    {t('weather.forecast.minMaxLabel')}:{' '}
                    {day.temperature_min_c !== null ? `${day.temperature_min_c}` : '--'} /{' '}
                    {day.temperature_max_c !== null
                      ? `${day.temperature_max_c} ${units.temperature}`
                      : t('weather.unavailable')}
                  </p>
                  <div className="text-xs text-ink-secondary space-y-0.5">
                    <p>
                      {t('weather.metrics.rainProbShort')}:{' '}
                      {day.precipitation_probability_max_pct !== null
                        ? `${day.precipitation_probability_max_pct}%`
                        : t('weather.unavailable')}
                    </p>
                    <p>
                      {t('weather.metrics.precipitation')}:{' '}
                      {day.precipitation_sum_mm !== null
                        ? `${day.precipitation_sum_mm} ${units.precipitation}`
                        : t('weather.unavailable')}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )
        )}
      </div>
    </Card>
  );
}
