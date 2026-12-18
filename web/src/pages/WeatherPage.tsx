import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Alert,
  Button,
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
  EmptyState,
  Select,
  Spinner,
} from '../components/ui';
import {
  CurrentWeatherCard,
  DiseaseRiskSection,
  ForecastPanel,
  SprayWindowSection,
} from '../components/weather';
import {
  buildWeatherLocationKey,
  settingsTable,
  weatherCacheTable,
} from '../db';
import { ApiClientError } from '../services/apiClient';
import { weatherApiService } from '../services/weatherApiService';
import { useOfflineStore } from '../stores/offlineStore';
import type { DistrictInfo, WeatherForecastResponse } from '../types/weather';

type WeatherLoadState =
  | { status: 'loading' }
  | {
      status: 'ready';
      data: WeatherForecastResponse;
      isCached?: boolean;
      isStale?: boolean;
      cachedFetchedAt?: string | null;
    }
  | { status: 'error'; message: string };

type ActiveLocation =
  | { mode: 'district'; district: string }
  | { mode: 'coordinates'; latitude: number; longitude: number };

const DEFAULT_DISTRICT_CODE = 'jaipur';

export function WeatherPage() {
  const { t } = useTranslation();
  const isOnline = useOfflineStore((s) => s.isOnline);

  const [districts, setDistricts] = useState<DistrictInfo[]>([]);
  const [districtsError, setDistrictsError] = useState<string | null>(null);

  const [activeLocation, setActiveLocation] = useState<ActiveLocation>({
    mode: 'district',
    district: DEFAULT_DISTRICT_CODE,
  });
  const [selectedCrop, setSelectedCrop] = useState('');
  const [weatherState, setWeatherState] = useState<WeatherLoadState>({
    status: 'loading',
  });
  const [geoMessage, setGeoMessage] = useState<string | null>(null);
  const [isLocating, setIsLocating] = useState(false);

  const requestAbortRef = useRef<AbortController | null>(null);

  const cropOptions = useMemo(
    () => [
      { value: '', label: t('weather.cropOptions.all') },
      { value: 'Wheat', label: t('cropDoctor.cropPresets.wheat') },
      { value: 'Mustard', label: t('cropDoctor.cropPresets.mustard') },
      { value: 'Pearl Millet (Bajra)', label: t('cropDoctor.cropPresets.bajra') },
      { value: 'Tomato', label: t('cropDoctor.cropPresets.tomato') },
      { value: 'Cotton', label: t('cropDoctor.cropPresets.cotton') },
      { value: 'Gram (Chana)', label: t('cropDoctor.cropPresets.chana') },
      { value: 'Cumin (Jeera)', label: t('cropDoctor.cropPresets.jeera') },
      { value: 'Onion', label: t('cropDoctor.cropPresets.onion') },
    ],
    [t]
  );

  const districtOptions = useMemo(() => {
    if (districts.length === 0) {
      return [{ value: DEFAULT_DISTRICT_CODE, label: 'Jaipur (Rajasthan)' }];
    }
    return districts.map((item) => ({
      value: item.code,
      label: `${item.name} (${item.state_name})`,
    }));
  }, [districts]);

  useEffect(() => {
    const controller = new AbortController();
    weatherApiService
      .listDistricts(controller.signal)
      .then((items) => {
        if (!controller.signal.aborted) {
          setDistricts(items);
          setDistrictsError(null);
        }
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        const msg =
          error instanceof ApiClientError
            ? error.message
            : t('weather.errors.loadDistricts');
        setDistrictsError(msg);
      });
    return () => controller.abort();
  }, [t]);

  const loadForecast = useCallback(
    async (location: ActiveLocation, crop: string, refresh = false) => {
      requestAbortRef.current?.abort();
      const controller = new AbortController();
      requestAbortRef.current = controller;

      setWeatherState({ status: 'loading' });

      const locationQuery =
        location.mode === 'district'
          ? { district: location.district }
          : { latitude: location.latitude, longitude: location.longitude };
      const locKey = buildWeatherLocationKey({
        ...locationQuery,
        crop: crop || undefined,
      });

      if (location.mode === 'district') {
        void settingsTable
          .set('last_selected_district', location.district)
          .catch(() => undefined);
      }

      try {
        const data = await weatherApiService.getForecast({
          ...locationQuery,
          hours: 48,
          days: 7,
          crop: crop || undefined,
          refresh,
          signal: controller.signal,
        });

        try {
          await weatherCacheTable.cacheForecast(locKey, data);
        } catch {
          // Non-fatal if IndexedDB quota is full.
        }

        if (!controller.signal.aborted) {
          setWeatherState({ status: 'ready', data, isCached: false, isStale: false });
        }
      } catch (error) {
        if (controller.signal.aborted) return;

        const canFallbackToCache =
          !isOnline ||
          (typeof navigator !== 'undefined' && navigator.onLine === false) ||
          !(error instanceof ApiClientError) ||
          error.status === 429 ||
          error.status >= 500;

        if (canFallbackToCache) {
          try {
            const cached = await weatherCacheTable.getCachedForecast(locKey);
            if (cached.data && !controller.signal.aborted) {
              setWeatherState({
                status: 'ready',
                data: cached.data,
                isCached: true,
                isStale: cached.isExpired,
                cachedFetchedAt: cached.fetchedAt,
              });
              return;
            }
          } catch {
            // Fall through to error alert.
          }
        }

        const message =
          error instanceof ApiClientError
            ? error.message
            : t('weather.errors.loadWeather');
        setWeatherState({ status: 'error', message });
      }
    },
    [isOnline, t]
  );

  useEffect(() => {
    void loadForecast(activeLocation, selectedCrop, false);
    return () => {
      requestAbortRef.current?.abort();
    };
  }, [activeLocation, selectedCrop, loadForecast]);

  const handleDistrictChange = (districtCode: string) => {
    setGeoMessage(null);
    setActiveLocation({ mode: 'district', district: districtCode });
  };

  const handleUseCurrentLocation = () => {
    setGeoMessage(null);
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGeoMessage(t('weather.errors.geolocationUnsupported'));
      return;
    }

    setIsLocating(true);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setIsLocating(false);
        setActiveLocation({
          mode: 'coordinates',
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
        });
      },
      (geoError) => {
        setIsLocating(false);
        if (geoError.code === geoError.PERMISSION_DENIED) {
          setGeoMessage(t('weather.errors.locationDenied'));
        } else {
          setGeoMessage(t('weather.errors.locationUnavailable'));
        }
      },
      { enableHighAccuracy: false, timeout: 10_000, maximumAge: 300_000 }
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold text-ink-primary sm:text-2xl">
            {t('weather.pageTitle')}
          </h1>
          <p className="mt-1 text-sm text-ink-secondary">
            {t('weather.pageSubtitle')}
          </p>
        </div>

        <Button
          type="button"
          variant="primary"
          disabled={weatherState.status === 'loading' || !isOnline}
          onClick={() => void loadForecast(activeLocation, selectedCrop, true)}
          className="w-full sm:w-auto"
        >
          {t('weather.refreshButton')}
        </Button>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>{t('weather.controlsTitle')}</CardTitle>
          <CardDescription>{t('weather.locationExplanation')}</CardDescription>
        </CardHeader>

        <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-3 md:items-end">
          <Select
            label={t('weather.districtLabel')}
            options={districtOptions}
            value={
              activeLocation.mode === 'district'
                ? activeLocation.district
                : DEFAULT_DISTRICT_CODE
            }
            onChange={(e) => handleDistrictChange(e.target.value)}
            disabled={weatherState.status === 'loading'}
          />

          <Select
            label={t('weather.cropLabel')}
            options={cropOptions}
            value={selectedCrop}
            onChange={(e) => setSelectedCrop(e.target.value)}
            disabled={weatherState.status === 'loading'}
          />

          <div>
            <Button
              type="button"
              variant="secondary"
              fullWidth
              isLoading={isLocating}
              disabled={isLocating || weatherState.status === 'loading'}
              onClick={handleUseCurrentLocation}
            >
              {isLocating
                ? t('weather.locatingButton')
                : t('weather.useLocationButton')}
            </Button>
          </div>
        </div>

        {activeLocation.mode === 'coordinates' && (
          <p className="mt-3 text-xs text-forest-800">
            {t('weather.usingDeviceLocation')}
          </p>
        )}

        {districtsError && (
          <div className="mt-3">
            <Alert variant="warning">{districtsError}</Alert>
          </div>
        )}

        {geoMessage && (
          <div className="mt-3">
            <Alert variant="warning" title={t('weather.locationFallbackTitle')}>
              {geoMessage}
            </Alert>
          </div>
        )}
      </Card>

      {weatherState.status === 'loading' && (
        <Card>
          <div className="flex justify-center py-8">
            <Spinner label={t('weather.loadingLabel')} />
          </div>
        </Card>
      )}

      {weatherState.status === 'error' && (
        <Card className="space-y-3">
          <Alert variant="error" title={t('weather.errors.title')}>
            {weatherState.message}
          </Alert>
          <Button
            type="button"
            variant="outline"
            onClick={() => void loadForecast(activeLocation, selectedCrop, true)}
          >
            {t('common.retry')}
          </Button>
        </Card>
      )}

      {weatherState.status === 'ready' && (
        weatherState.data.hourly.length === 0 &&
        weatherState.data.current.temperature_c === null ? (
          <EmptyState
            title={t('weather.emptyTitle')}
            description={t('weather.emptyDescription')}
            action={
              <Button
                type="button"
                variant="secondary"
                onClick={() => void loadForecast(activeLocation, selectedCrop, true)}
              >
                {t('common.retry')}
              </Button>
            }
          />
        ) : (
          <div className="space-y-6">
            {weatherState.isCached && (
              <Alert
                variant="warning"
                title={
                  weatherState.isStale
                    ? t('offline.staleWeatherTitle')
                    : t('offline.cachedDataBadge')
                }
              >
                {weatherState.isStale
                  ? t('offline.staleWeatherNote', {
                      time: weatherState.cachedFetchedAt
                        ? new Date(weatherState.cachedFetchedAt).toLocaleString()
                        : t('weather.unavailable'),
                    })
                  : t('offline.cachedWeatherNote', {
                      time: weatherState.cachedFetchedAt
                        ? new Date(weatherState.cachedFetchedAt).toLocaleString()
                        : t('weather.unavailable'),
                    })}
              </Alert>
            )}
            <CurrentWeatherCard data={weatherState.data} />

            <SprayWindowSection
              sprayWindow={weatherState.data.spray_window}
              units={weatherState.data.units}
              fetchedAt={weatherState.data.fetched_at}
              timezone={weatherState.data.timezone}
            />

            <DiseaseRiskSection diseaseRisk={weatherState.data.disease_risk} />

            <ForecastPanel
              hourly={weatherState.data.hourly}
              daily={weatherState.data.daily}
              units={weatherState.data.units}
              timezone={weatherState.data.timezone}
            />
          </div>
        )
      )}
    </div>
  );
}
