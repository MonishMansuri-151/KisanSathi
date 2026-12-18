export type SprayStatus =
  | 'favorable_weather'
  | 'caution'
  | 'unfavorable_weather'
  | 'insufficient_data';

export type DiseaseRiskLevel =
  | 'low'
  | 'moderate'
  | 'high'
  | 'insufficient_data';

export interface DistrictInfo {
  code: string;
  name: string;
  state_code: string;
  state_name: string;
  latitude: number;
  longitude: number;
}

export interface WeatherUnits {
  temperature: string;
  humidity: string;
  wind_speed: string;
  wind_gusts: string;
  precipitation: string;
  precipitation_probability: string;
}

export interface CurrentWeatherData {
  timestamp: string | null;
  temperature_c: number | null;
  relative_humidity_pct: number | null;
  precipitation_mm: number | null;
  wind_speed_kmh: number | null;
  wind_gusts_kmh: number | null;
  weather_code: number | null;
  condition_key: string;
  condition_label: string;
}

export interface HourlyWeatherPoint {
  timestamp: string;
  temperature_c: number | null;
  relative_humidity_pct: number | null;
  precipitation_probability_pct: number | null;
  precipitation_mm: number | null;
  wind_speed_kmh: number | null;
  wind_gusts_kmh: number | null;
  weather_code: number | null;
  condition_key: string;
  condition_label: string;
}

export interface DailyWeatherPoint {
  date: string;
  temperature_max_c: number | null;
  temperature_min_c: number | null;
  precipitation_probability_max_pct: number | null;
  precipitation_sum_mm: number | null;
  wind_speed_max_kmh: number | null;
  wind_gusts_max_kmh: number | null;
  weather_code: number | null;
  condition_key: string;
  condition_label: string;
}

export interface SprayThresholdsUsed {
  wind_preferred_max_kmh: number;
  wind_caution_max_kmh: number;
  gust_caution_max_kmh: number;
  rain_prob_preferred_max_pct: number;
  rain_prob_caution_max_pct: number;
  precip_max_mm: number;
  temp_min_c: number;
  temp_caution_max_c: number;
  temp_unfavorable_max_c: number;
}

export interface SprayWindowSlot {
  timestamp: string;
  status: SprayStatus;
  temperature_c: number | null;
  wind_speed_kmh: number | null;
  wind_gusts_kmh: number | null;
  precipitation_probability_pct: number | null;
  precipitation_mm: number | null;
  reasons: string[];
}

export interface SprayWindowSummary {
  current_status: SprayStatus;
  current_reasons: string[];
  slots: SprayWindowSlot[];
  thresholds_used: SprayThresholdsUsed;
  label_override_notice: string;
}

export interface DiseaseRiskFactor {
  factor: string;
  observed_value: string;
  note: string;
}

export interface DiseaseRiskAssessment {
  risk_level: DiseaseRiskLevel;
  is_crop_specific: boolean;
  crop_selected: string | null;
  relevant_weather_factors: DiseaseRiskFactor[];
  explanation: string;
  forecast_period: string;
  confidence_note: string;
  recommended_monitoring_action: string;
  disclaimer: string;
}

export interface WeatherCurrentResponse {
  location_name: string;
  district_code: string | null;
  location_source: 'district' | 'coordinates';
  timezone: string;
  timezone_abbreviation: string | null;
  latitude: number;
  longitude: number;
  fetched_at: string;
  expires_at: string;
  cache_hit: boolean;
  provider: 'open-meteo' | 'met-no';
  units: WeatherUnits;
  current: CurrentWeatherData;
  spray_window: SprayWindowSummary;
  disease_risk: DiseaseRiskAssessment;
  warnings: string[];
}

export interface WeatherForecastResponse extends WeatherCurrentResponse {
  forecast_hours: number;
  forecast_days: number;
  hourly: HourlyWeatherPoint[];
  daily: DailyWeatherPoint[];
}

export interface WeatherQueryParams {
  district?: string;
  latitude?: number;
  longitude?: number;
  hours?: number;
  days?: number;
  crop?: string;
  refresh?: boolean;
  signal?: AbortSignal;
}
