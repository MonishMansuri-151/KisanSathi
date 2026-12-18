"""Pydantic schemas for Open-Meteo weather intelligence, spray window, and disease risk."""

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field

SprayStatus = Literal[
    "favorable_weather",
    "caution",
    "unfavorable_weather",
    "insufficient_data",
]

DiseaseRiskLevel = Literal[
    "low",
    "moderate",
    "high",
    "insufficient_data",
]


class DistrictInfo(BaseModel):
    """Supported agricultural district metadata."""

    code: str
    name: str
    state_code: str
    state_name: str
    latitude: float
    longitude: float


class WeatherUnits(BaseModel):
    """Measurement units used across weather payloads."""

    temperature: str = "°C"
    humidity: str = "%"
    wind_speed: str = "km/h"
    wind_gusts: str = "km/h"
    precipitation: str = "mm"
    precipitation_probability: str = "%"


class CurrentWeatherData(BaseModel):
    """Current observed/modelled surface weather returned by Open-Meteo."""

    timestamp: str | None = None
    temperature_c: float | None = None
    relative_humidity_pct: int | None = None
    precipitation_mm: float | None = None
    wind_speed_kmh: float | None = None
    wind_gusts_kmh: float | None = None
    weather_code: int | None = None
    condition_key: str = "unknown"
    condition_label: str = "Unknown"


class HourlyWeatherPoint(BaseModel):
    """Single hourly forecast entry."""

    timestamp: str
    temperature_c: float | None = None
    relative_humidity_pct: int | None = None
    precipitation_probability_pct: int | None = None
    precipitation_mm: float | None = None
    wind_speed_kmh: float | None = None
    wind_gusts_kmh: float | None = None
    weather_code: int | None = None
    condition_key: str = "unknown"
    condition_label: str = "Unknown"


class DailyWeatherPoint(BaseModel):
    """Single daily forecast summary."""

    date: str
    temperature_max_c: float | None = None
    temperature_min_c: float | None = None
    precipitation_probability_max_pct: int | None = None
    precipitation_sum_mm: float | None = None
    wind_speed_max_kmh: float | None = None
    wind_gusts_max_kmh: float | None = None
    weather_code: int | None = None
    condition_key: str = "unknown"
    condition_label: str = "Unknown"


class SprayThresholdsUsed(BaseModel):
    """Transparent configurable screening thresholds applied by spray_window_service."""

    wind_preferred_max_kmh: float
    wind_caution_max_kmh: float
    gust_caution_max_kmh: float
    rain_prob_preferred_max_pct: int
    rain_prob_caution_max_pct: int
    precip_max_mm: float
    temp_min_c: float
    temp_caution_max_c: float
    temp_unfavorable_max_c: float


class SprayWindowSlot(BaseModel):
    """Weather screening evaluation for one forecast hour."""

    timestamp: str
    status: SprayStatus
    temperature_c: float | None = None
    wind_speed_kmh: float | None = None
    wind_gusts_kmh: float | None = None
    precipitation_probability_pct: int | None = None
    precipitation_mm: float | None = None
    reasons: list[str] = Field(default_factory=list)


class SprayWindowSummary(BaseModel):
    """Preliminary general weather screening for field spray operations."""

    current_status: SprayStatus
    current_reasons: list[str] = Field(default_factory=list)
    slots: list[SprayWindowSlot] = Field(default_factory=list)
    thresholds_used: SprayThresholdsUsed
    label_override_notice: str = (
        "Always follow the exact product label, crop instructions, PPE requirements "
        "and expert guidance. This weather indicator does not replace pesticide label instructions."
    )


class DiseaseRiskFactor(BaseModel):
    """Single weather factor contributing to the environmental risk score."""

    factor: str
    observed_value: str
    note: str


class DiseaseRiskAssessment(BaseModel):
    """Preliminary weather-based crop disease risk radar output."""

    risk_level: DiseaseRiskLevel
    is_crop_specific: bool = False
    crop_selected: str | None = None
    relevant_weather_factors: list[DiseaseRiskFactor] = Field(default_factory=list)
    explanation: str
    forecast_period: str
    confidence_note: str
    recommended_monitoring_action: str
    disclaimer: str = (
        "General weather-related risk indicator. This does not confirm crop disease."
    )


class WeatherCurrentResponse(BaseModel):
    """Response schema for GET /api/v1/weather/current."""

    location_name: str
    district_code: str | None = None
    location_source: Literal["district", "coordinates"]
    timezone: str
    timezone_abbreviation: str | None = None
    latitude: float
    longitude: float
    fetched_at: datetime
    expires_at: datetime
    cache_hit: bool = False
    provider: Literal["open-meteo", "met-no"] = "open-meteo"
    units: WeatherUnits = Field(default_factory=WeatherUnits)
    current: CurrentWeatherData
    spray_window: SprayWindowSummary
    disease_risk: DiseaseRiskAssessment
    warnings: list[str] = Field(default_factory=list)


class WeatherForecastResponse(WeatherCurrentResponse):
    """Response schema for GET /api/v1/weather/forecast."""

    forecast_hours: int
    forecast_days: int
    hourly: list[HourlyWeatherPoint] = Field(default_factory=list)
    daily: list[DailyWeatherPoint] = Field(default_factory=list)
