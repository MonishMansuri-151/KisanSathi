import type { WeatherForecastResponse } from '../types/weather';
import {
  normalizeStorageError,
  offlineDb,
  type KisanSathiOfflineDB,
} from './database';

export function buildWeatherLocationKey(params: {
  district?: string;
  latitude?: number;
  longitude?: number;
  crop?: string;
}): string {
  const cropSuffix = params.crop?.trim() ? `::${params.crop.trim().toLowerCase()}` : '';
  if (params.district?.trim()) {
    return `district:${params.district.trim().toLowerCase()}${cropSuffix}`;
  }
  if (typeof params.latitude === 'number' && typeof params.longitude === 'number') {
    return `coords:${params.latitude.toFixed(2)},${params.longitude.toFixed(2)}${cropSuffix}`;
  }
  return `district:jaipur${cropSuffix}`;
}

export const weatherCacheTable = {
  async cacheForecast(
    locationKey: string,
    data: WeatherForecastResponse,
    db: KisanSathiOfflineDB = offlineDb
  ): Promise<void> {
    try {
      await db.weatherCache.put({
        location_key: locationKey,
        weather_data: data,
        fetched_at: data.fetched_at,
        expires_at: data.expires_at,
      });
    } catch (error) {
      throw normalizeStorageError(error);
    }
  },

  async getCachedForecast(
    locationKey: string,
    db: KisanSathiOfflineDB = offlineDb
  ): Promise<{
    data: WeatherForecastResponse | null;
    fetchedAt: string | null;
    isExpired: boolean;
  }> {
    try {
      const row = await db.weatherCache.get(locationKey);
      if (!row) {
        return { data: null, fetchedAt: null, isExpired: false };
      }
      const expiresMs = Date.parse(row.expires_at);
      const isExpired = Number.isNaN(expiresMs) || expiresMs < Date.now();
      return {
        data: row.weather_data,
        fetchedAt: row.fetched_at,
        isExpired,
      };
    } catch (error) {
      throw normalizeStorageError(error);
    }
  },

  async clearAll(db: KisanSathiOfflineDB = offlineDb): Promise<void> {
    try {
      await db.weatherCache.clear();
    } catch (error) {
      throw normalizeStorageError(error);
    }
  },
};
