import { firebaseAuth } from '../config/firebase';
import type {
  DistrictInfo,
  WeatherCurrentResponse,
  WeatherForecastResponse,
  WeatherQueryParams,
} from '../types/weather';
import { apiClient } from './apiClient';

async function buildOptionalAuthHeaders(): Promise<Record<string, string>> {
  const headers: Record<string, string> = {};
  const user = firebaseAuth?.currentUser;
  if (user) {
    const token = await user.getIdToken();
    headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}

function buildWeatherQueryString(params: WeatherQueryParams): string {
  const search = new URLSearchParams();
  if (params.district) {
    search.set('district', params.district);
  }
  if (typeof params.latitude === 'number' && typeof params.longitude === 'number') {
    search.set('latitude', params.latitude.toFixed(4));
    search.set('longitude', params.longitude.toFixed(4));
  }
  if (typeof params.hours === 'number') {
    search.set('hours', String(params.hours));
  }
  if (typeof params.days === 'number') {
    search.set('days', String(params.days));
  }
  if (params.crop && params.crop.trim()) {
    search.set('crop', params.crop.trim());
  }
  if (params.refresh) {
    search.set('refresh', 'true');
  }
  const qs = search.toString();
  return qs ? `?${qs}` : '';
}

export const weatherApiService = {
  async listDistricts(signal?: AbortSignal): Promise<DistrictInfo[]> {
    return apiClient.get<DistrictInfo[]>('/v1/weather/districts', {
      signal,
      timeoutMs: 10_000,
    });
  },

  async getCurrentWeather(params: WeatherQueryParams): Promise<WeatherCurrentResponse> {
    const headers = await buildOptionalAuthHeaders();
    const qs = buildWeatherQueryString(params);
    return apiClient.get<WeatherCurrentResponse>(`/v1/weather/current${qs}`, {
      signal: params.signal,
      timeoutMs: 15_000,
      headers,
    });
  },

  async getForecast(params: WeatherQueryParams): Promise<WeatherForecastResponse> {
    const headers = await buildOptionalAuthHeaders();
    const qs = buildWeatherQueryString(params);
    return apiClient.get<WeatherForecastResponse>(`/v1/weather/forecast${qs}`, {
      signal: params.signal,
      timeoutMs: 15_000,
      headers,
    });
  },
};
