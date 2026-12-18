import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { weatherCacheTable } from '../../db';
import { ApiClientError } from '../../services/apiClient';
import { weatherApiService } from '../../services/weatherApiService';
import { useLanguageStore } from '../../stores/languageStore';
import type { DistrictInfo, WeatherForecastResponse } from '../../types/weather';
import { WeatherPage } from '../WeatherPage';

const MOCK_DISTRICTS: DistrictInfo[] = [
  {
    code: 'jaipur',
    name: 'Jaipur',
    state_code: 'RJ',
    state_name: 'Rajasthan',
    latitude: 26.9124,
    longitude: 75.7873,
  },
  {
    code: 'sikar',
    name: 'Sikar',
    state_code: 'RJ',
    state_name: 'Rajasthan',
    latitude: 27.6094,
    longitude: 75.1398,
  },
];

function makeForecastResponse(
  overrides: Partial<WeatherForecastResponse> = {}
): WeatherForecastResponse {
  return {
    location_name: 'Jaipur, Rajasthan',
    district_code: 'jaipur',
    location_source: 'district',
    timezone: 'Asia/Kolkata',
    timezone_abbreviation: 'IST',
    latitude: 26.9124,
    longitude: 75.7873,
    fetched_at: '2026-12-18T05:00:00Z',
    expires_at: '2026-12-18T05:10:00Z',
    cache_hit: false,
    provider: 'open-meteo',
    forecast_hours: 48,
    forecast_days: 7,
    units: {
      temperature: '°C',
      humidity: '%',
      wind_speed: 'km/h',
      wind_gusts: 'km/h',
      precipitation: 'mm',
      precipitation_probability: '%',
    },
    current: {
      timestamp: '2026-12-18T10:30',
      temperature_c: 24.5,
      relative_humidity_pct: 52,
      precipitation_mm: 0.0,
      wind_speed_kmh: 7.2,
      wind_gusts_kmh: 11.4,
      weather_code: 1,
      condition_key: 'partly_cloudy',
      condition_label: 'Mainly clear to overcast',
    },
    hourly: [
      {
        timestamp: '2026-12-18T11:00',
        temperature_c: 25.0,
        relative_humidity_pct: 50,
        precipitation_probability_pct: 10,
        precipitation_mm: 0.0,
        wind_speed_kmh: 7.5,
        wind_gusts_kmh: 11.0,
        weather_code: 1,
        condition_key: 'partly_cloudy',
        condition_label: 'Mainly clear to overcast',
      },
    ],
    daily: [
      {
        date: '2026-12-18',
        temperature_max_c: 27.0,
        temperature_min_c: 13.0,
        precipitation_probability_max_pct: 15,
        precipitation_sum_mm: 0.0,
        wind_speed_max_kmh: 9.0,
        wind_gusts_max_kmh: 14.0,
        weather_code: 0,
        condition_key: 'clear_sky',
        condition_label: 'Clear sky',
      },
    ],
    spray_window: {
      current_status: 'favorable_weather',
      current_reasons: [
        'Wind (7.2 km/h), temperature (24.5°C), and 10% rain chance appear within preliminary general screening limits.',
      ],
      slots: [
        {
          timestamp: '2026-12-18T11:00',
          status: 'favorable_weather',
          temperature_c: 25.0,
          wind_speed_kmh: 7.5,
          wind_gusts_kmh: 11.0,
          precipitation_probability_pct: 10,
          precipitation_mm: 0.0,
          reasons: ['Wind and rain chance within general limits.'],
        },
      ],
      thresholds_used: {
        wind_preferred_max_kmh: 10,
        wind_caution_max_kmh: 15,
        gust_caution_max_kmh: 20,
        rain_prob_preferred_max_pct: 30,
        rain_prob_caution_max_pct: 50,
        precip_max_mm: 0.5,
        temp_min_c: 10,
        temp_caution_max_c: 32,
        temp_unfavorable_max_c: 36,
      },
      label_override_notice:
        'Always follow the exact product label, crop instructions, PPE requirements and expert guidance. This weather indicator does not replace pesticide label instructions.',
    },
    disease_risk: {
      risk_level: 'low',
      is_crop_specific: false,
      crop_selected: null,
      relevant_weather_factors: [
        {
          factor: 'Relative humidity',
          observed_value: 'Avg 50% (peak 52%)',
          note: '0 hour(s) at or above 80% humidity.',
        },
      ],
      explanation: 'Forecast humidity and rainfall remain relatively low.',
      forecast_period: 'Next 48 hours',
      confidence_note: 'General environmental screening heuristic using forecast averages.',
      recommended_monitoring_action: 'Continue routine weekly field observation.',
      disclaimer:
        'General weather-related risk indicator. This does not confirm crop disease.',
    },
    warnings: [],
    ...overrides,
  };
}

function renderWeatherPage() {
  return render(
    <MemoryRouter>
      <WeatherPage />
    </MemoryRouter>
  );
}

describe('WeatherPage', () => {
  beforeEach(async () => {
    vi.restoreAllMocks();
    window.localStorage.clear();
    await weatherCacheTable.clearAll();
    act(() => {
      useLanguageStore.getState().setLanguage('en');
    });
  });

  it('renders current weather, hourly/daily forecast, spray window, disease risk, and handles district switch', async () => {
    vi.spyOn(weatherApiService, 'listDistricts').mockResolvedValue(MOCK_DISTRICTS);
    const forecastSpy = vi
      .spyOn(weatherApiService, 'getForecast')
      .mockResolvedValueOnce(makeForecastResponse())
      .mockResolvedValueOnce(
        makeForecastResponse({
          location_name: 'Sikar, Rajasthan',
          district_code: 'sikar',
          current: {
            timestamp: '2026-12-18T10:30',
            temperature_c: 29.0,
            relative_humidity_pct: 40,
            precipitation_mm: 0.0,
            wind_speed_kmh: 17.5,
            wind_gusts_kmh: 24.0,
            weather_code: 0,
            condition_key: 'clear_sky',
            condition_label: 'Clear sky',
          },
          spray_window: {
            ...makeForecastResponse().spray_window,
            current_status: 'unfavorable_weather',
          },
        })
      );

    renderWeatherPage();

    expect(
      screen.getByText(/fetching live weather forecast from open-meteo/i)
    ).toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByText('Jaipur, Rajasthan')).toBeInTheDocument();
    });

    expect(screen.getByText('24.5 °C')).toBeInTheDocument();
    expect(screen.getByText('52 %')).toBeInTheDocument();
    expect(screen.getByText('7.2 km/h')).toBeInTheDocument();
    expect(
      screen.getByText(/does not replace pesticide label instructions/i)
    ).toBeInTheDocument();
    expect(
      screen.getByText(/does not confirm crop disease/i)
    ).toBeInTheDocument();
    expect(screen.getAllByText('25 °C').length).toBeGreaterThanOrEqual(1);

    // Switch to 7-day daily tab
    fireEvent.click(screen.getByRole('button', { name: /7-day \(1d\)/i }));
    expect(screen.getByText(/13 \/ 27 °c/i)).toBeInTheDocument();

    // Switch district to Sikar
    const districtSelect = screen.getByLabelText(/district/i);
    fireEvent.change(districtSelect, { target: { value: 'sikar' } });

    await waitFor(() => {
      expect(forecastSpy).toHaveBeenLastCalledWith(
        expect.objectContaining({ district: 'sikar' })
      );
      expect(screen.getByText('Sikar, Rajasthan')).toBeInTheDocument();
      expect(screen.getByText('Unfavorable Weather')).toBeInTheDocument();
    });
  });

  it('handles browser geolocation denial and granted coordinates safely', async () => {
    vi.spyOn(weatherApiService, 'listDistricts').mockResolvedValue(MOCK_DISTRICTS);
    const forecastSpy = vi
      .spyOn(weatherApiService, 'getForecast')
      .mockResolvedValue(makeForecastResponse());

    const getCurrentPosition = vi
      .fn()
      .mockImplementationOnce((_ok, err) => {
        err({ code: 1, PERMISSION_DENIED: 1 });
      })
      .mockImplementationOnce((ok) => {
        ok({ coords: { latitude: 26.85, longitude: 75.81 } });
      });

    Object.defineProperty(globalThis.navigator, 'geolocation', {
      configurable: true,
      value: { getCurrentPosition },
    });

    renderWeatherPage();

    await waitFor(() => {
      expect(screen.getByText('Jaipur, Rajasthan')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /use current location/i }));

    await waitFor(() => {
      expect(
        screen.getByText(/location permission was denied/i)
      ).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /use current location/i }));

    await waitFor(() => {
      expect(forecastSpy).toHaveBeenCalledWith(
        expect.objectContaining({ latitude: 26.85, longitude: 75.81 })
      );
    });
  });

  it('shows provider error state with retry and updates labels on language switch', async () => {
    vi.spyOn(weatherApiService, 'listDistricts').mockResolvedValue(MOCK_DISTRICTS);
    vi.spyOn(weatherApiService, 'getForecast')
      .mockRejectedValueOnce(
        new ApiClientError('Weather provider timed out', 504, 'WEATHER_TIMEOUT')
      )
      .mockResolvedValueOnce(makeForecastResponse());

    renderWeatherPage();

    await waitFor(() => {
      expect(screen.getByText(/weather provider timed out/i)).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /retry/i }));

    await waitFor(() => {
      expect(screen.getByText('Jaipur, Rajasthan')).toBeInTheDocument();
    });

    act(() => {
      useLanguageStore.getState().setLanguage('hi');
    });

    await waitFor(() => {
      expect(
        screen.getByText('मौसम जानकारी और स्मार्ट छिड़काव विंडो')
      ).toBeInTheDocument();
    });
  });
});
