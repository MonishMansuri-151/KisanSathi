"""Weather intelligence endpoints backed by Open-Meteo, spray screening, and disease risk."""

import math
from typing import Literal

from fastapi import APIRouter, Depends, Query

from _app.core.config import Settings, get_settings
from _app.core.exceptions import AppError
from _app.data.districts import list_districts, resolve_district
from _app.dependencies.auth import get_optional_db_user
from _app.models.user import User
from _app.schemas.weather import (
    DistrictInfo,
    WeatherCurrentResponse,
    WeatherForecastResponse,
)
from _app.services.disease_risk_service import build_disease_risk_assessment
from _app.services.spray_window_service import build_spray_window_summary
from _app.services.weather_service import (
    RawOpenMeteoBundle,
    WeatherProvider,
    get_weather_service,
)

router = APIRouter(prefix="/weather", tags=["weather"])


def _weather_provider_dep(settings: Settings = Depends(get_settings)) -> WeatherProvider:
    return get_weather_service(settings)


def _resolve_location(
    *,
    district: str | None,
    latitude: float | None,
    longitude: float | None,
) -> tuple[float, float, str, str | None, Literal["district", "coordinates"]]:
    if district is not None and district.strip():
        entry = resolve_district(district)
        return (
            entry.latitude,
            entry.longitude,
            f"{entry.name}, {entry.state_name}",
            entry.code,
            "district",
        )

    if latitude is None and longitude is None:
        raise AppError(
            code="LOCATION_REQUIRED",
            message="Please select a supported district or provide latitude and longitude.",
            status_code=400,
        )

    if latitude is None or longitude is None:
        raise AppError(
            code="INVALID_COORDINATES",
            message="Both latitude and longitude must be provided together.",
            status_code=400,
        )

    if (
        not math.isfinite(latitude)
        or not math.isfinite(longitude)
        or latitude < -90.0
        or latitude > 90.0
        or longitude < -180.0
        or longitude > 180.0
    ):
        raise AppError(
            code="INVALID_COORDINATES",
            message="Coordinates are out of range. Latitude must be -90..90 and longitude -180..180.",
            status_code=400,
        )

    return (
        latitude,
        longitude,
        f"Selected location ({latitude:.2f}°, {longitude:.2f}°)",
        None,
        "coordinates",
    )


def _extract_weather_warnings(bundle: RawOpenMeteoBundle, settings: Settings) -> list[str]:
    warnings: list[str] = []
    cur = bundle.current

    if cur.weather_code in (95, 96, 99) or any(
        h.weather_code in (95, 96, 99) for h in bundle.hourly[:24]
    ):
        warnings.append(
            "Thunderstorm conditions indicated in the next 24 hours; pause field spraying and avoid open fields."
        )

    if (
        cur.wind_speed_kmh is not None
        and cur.wind_speed_kmh > settings.spray_wind_caution_max_kmh
    ) or (
        cur.wind_gusts_kmh is not None
        and cur.wind_gusts_kmh > settings.spray_gust_caution_max_kmh
    ):
        warnings.append(
            "High surface wind or gusts right now; chemical spray drift risk is elevated."
        )

    max_temp_24h = max(
        (h.temperature_c for h in bundle.hourly[:24] if h.temperature_c is not None),
        default=cur.temperature_c,
    )
    if max_temp_24h is not None and max_temp_24h >= settings.spray_temp_unfavorable_max_c:
        warnings.append(
            f"High daytime heat (up to {max_temp_24h:.1f}°C) expected; schedule fieldwork during cooler morning/evening hours."
        )

    max_rain_prob_24h = max(
        (
            h.precipitation_probability_pct
            for h in bundle.hourly[:24]
            if h.precipitation_probability_pct is not None
        ),
        default=None,
    )
    if (
        max_rain_prob_24h is not None
        and max_rain_prob_24h > settings.spray_rain_prob_caution_max_pct
    ):
        warnings.append(
            f"Rain probability reaches {max_rain_prob_24h}% within 24 hours; check wash-off periods on product labels."
        )

    return warnings


@router.get("/districts", response_model=list[DistrictInfo])
async def get_supported_districts(
    state: str | None = Query(default=None, description="Optional state code filter, e.g. RJ."),
) -> list[DistrictInfo]:
    """Return configured districts and centroids so UI components do not hardcode coordinates."""
    return [
        DistrictInfo(
            code=d.code,
            name=d.name,
            state_code=d.state_code,
            state_name=d.state_name,
            latitude=d.latitude,
            longitude=d.longitude,
        )
        for d in list_districts(state_code=state)
    ]


@router.get("/current", response_model=WeatherCurrentResponse)
async def get_current_weather(
    district: str | None = Query(default=None, description="Supported district code or name."),
    latitude: float | None = Query(default=None, description="Optional decimal latitude (-90..90)."),
    longitude: float | None = Query(default=None, description="Optional decimal longitude (-180..180)."),
    crop: str | None = Query(default=None, max_length=80, description="Optional selected crop name."),
    refresh: bool = Query(default=False, description="Bypass short-lived weather cache."),
    _current_user: User | None = Depends(get_optional_db_user),
    settings: Settings = Depends(get_settings),
    weather_provider: WeatherProvider = Depends(_weather_provider_dep),
) -> WeatherCurrentResponse:
    """Fetch current Open-Meteo weather plus preliminary spray screening and disease risk."""
    lat, lon, loc_name, district_code, loc_source = _resolve_location(
        district=district,
        latitude=latitude,
        longitude=longitude,
    )

    bundle = await weather_provider.fetch_forecast(
        latitude=lat,
        longitude=lon,
        forecast_hours=48,
        forecast_days=1,
        refresh=refresh,
    )

    spray_summary = build_spray_window_summary(
        current=bundle.current,
        hourly=bundle.hourly,
        settings=settings,
    )
    disease_risk = build_disease_risk_assessment(
        current=bundle.current,
        hourly=bundle.hourly,
        settings=settings,
        crop_selected=crop,
    )

    return WeatherCurrentResponse(
        location_name=loc_name,
        district_code=district_code,
        location_source=loc_source,
        timezone=bundle.timezone,
        timezone_abbreviation=bundle.timezone_abbreviation,
        latitude=bundle.latitude,
        longitude=bundle.longitude,
        fetched_at=bundle.fetched_at,
        expires_at=bundle.expires_at,
        cache_hit=bundle.cache_hit,
        provider=bundle.provider,
        current=bundle.current,
        spray_window=spray_summary,
        disease_risk=disease_risk,
        warnings=_extract_weather_warnings(bundle, settings),
    )


@router.get("/forecast", response_model=WeatherForecastResponse)
async def get_weather_forecast(
    district: str | None = Query(default=None, description="Supported district code or name."),
    latitude: float | None = Query(default=None, description="Optional decimal latitude (-90..90)."),
    longitude: float | None = Query(default=None, description="Optional decimal longitude (-180..180)."),
    hours: int = Query(default=48, description="Hourly forecast horizon (1 to 48 hours)."),
    days: int = Query(default=7, description="Daily forecast horizon (1 to 7 days)."),
    crop: str | None = Query(default=None, max_length=80, description="Optional selected crop name."),
    refresh: bool = Query(default=False, description="Bypass short-lived weather cache."),
    _current_user: User | None = Depends(get_optional_db_user),
    settings: Settings = Depends(get_settings),
    weather_provider: WeatherProvider = Depends(_weather_provider_dep),
) -> WeatherForecastResponse:
    """Fetch Open-Meteo current, 24-48h hourly, and up to 7-day forecast with heuristics."""
    if hours < 1 or hours > 48:
        raise AppError(
            code="INVALID_FORECAST_DURATION",
            message="Forecast 'hours' parameter must be between 1 and 48.",
            status_code=400,
        )
    if days < 1 or days > 7:
        raise AppError(
            code="INVALID_FORECAST_DURATION",
            message="Forecast 'days' parameter must be between 1 and 7.",
            status_code=400,
        )

    lat, lon, loc_name, district_code, loc_source = _resolve_location(
        district=district,
        latitude=latitude,
        longitude=longitude,
    )

    bundle = await weather_provider.fetch_forecast(
        latitude=lat,
        longitude=lon,
        forecast_hours=hours,
        forecast_days=days,
        refresh=refresh,
    )

    spray_summary = build_spray_window_summary(
        current=bundle.current,
        hourly=bundle.hourly,
        settings=settings,
    )
    disease_risk = build_disease_risk_assessment(
        current=bundle.current,
        hourly=bundle.hourly,
        settings=settings,
        crop_selected=crop,
    )

    return WeatherForecastResponse(
        location_name=loc_name,
        district_code=district_code,
        location_source=loc_source,
        timezone=bundle.timezone,
        timezone_abbreviation=bundle.timezone_abbreviation,
        latitude=bundle.latitude,
        longitude=bundle.longitude,
        fetched_at=bundle.fetched_at,
        expires_at=bundle.expires_at,
        cache_hit=bundle.cache_hit,
        provider=bundle.provider,
        forecast_hours=hours,
        forecast_days=days,
        current=bundle.current,
        hourly=bundle.hourly,
        daily=bundle.daily,
        spray_window=spray_summary,
        disease_risk=disease_risk,
        warnings=_extract_weather_warnings(bundle, settings),
    )
