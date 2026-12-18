"""Open-Meteo weather provider client and short-lived TTL response cache."""

from collections import defaultdict
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
import logging
import time
from typing import Any, Literal, Protocol

import httpx

from _app.core.config import Settings, get_settings
from _app.core.exceptions import AppError
from _app.schemas.weather import (
    CurrentWeatherData,
    DailyWeatherPoint,
    HourlyWeatherPoint,
)

logger = logging.getLogger("kisansathi.weather")

_MAX_CACHE_ENTRIES = 256


@dataclass(frozen=True)
class RawOpenMeteoBundle:
    """Normalized forecast payload returned by OpenMeteoWeatherService."""

    timezone: str
    timezone_abbreviation: str | None
    latitude: float
    longitude: float
    fetched_at: datetime
    expires_at: datetime
    cache_hit: bool
    current: CurrentWeatherData
    hourly: list[HourlyWeatherPoint]
    daily: list[DailyWeatherPoint]
    provider: Literal["open-meteo", "met-no"] = "open-meteo"


@dataclass
class _CacheEntry:
    bundle: RawOpenMeteoBundle
    expires_monotonic: float


_WEATHER_CACHE: dict[tuple[float, float, int, int], _CacheEntry] = {}


def clear_weather_cache() -> None:
    """Clear the in-memory weather TTL cache (useful in automated tests)."""
    _WEATHER_CACHE.clear()


def map_wmo_code(code: int | None) -> tuple[str, str]:
    """Map WMO weather interpretation codes to normalized translation keys and English labels."""
    if code is None:
        return "unknown", "Weather data unavailable"
    if code == 0:
        return "clear_sky", "Clear sky"
    if code in (1, 2, 3):
        return "partly_cloudy", "Mainly clear to overcast"
    if code in (45, 48):
        return "fog", "Fog"
    if code in (51, 53, 55, 56, 57):
        return "drizzle", "Drizzle"
    if code in (61, 63, 65, 66, 67):
        return "rain", "Rain"
    if code in (71, 73, 75, 77, 85, 86):
        return "snow", "Snow / hail"
    if code in (80, 81, 82):
        return "rain_showers", "Rain showers"
    if code in (95, 96, 99):
        return "thunderstorm", "Thunderstorm"
    return "unknown", "Mixed conditions"


def _as_float(value: Any) -> float | None:
    if value is None or isinstance(value, bool):
        return None
    try:
        return float(value)
    except (TypeError, ValueError):
        return None


def _as_int(value: Any) -> int | None:
    if value is None or isinstance(value, bool):
        return None
    try:
        return int(round(float(value)))
    except (TypeError, ValueError):
        return None


def _series_value(series: Any, index: int) -> Any:
    if isinstance(series, list) and 0 <= index < len(series):
        return series[index]
    return None


_IST_TZ = timezone(timedelta(hours=5, minutes=30))


def map_met_no_symbol_to_wmo(symbol_code: str | None) -> int | None:
    """Map MET Norway Locationforecast symbol_code to an approximate WMO code."""
    if not symbol_code:
        return None
    norm = symbol_code.strip().lower()
    if "thunder" in norm:
        return 95
    if norm.startswith("clearsky"):
        return 0
    if norm.startswith(("fair", "partlycloudy", "cloudy")):
        return 1
    if norm.startswith("fog"):
        return 45
    if "rainshowers" in norm:
        return 80
    if "drizzle" in norm:
        return 51
    if "snow" in norm or "sleet" in norm or "hail" in norm:
        return 71
    if "rain" in norm:
        return 61
    return None


def _mps_to_kmh(value: Any) -> float | None:
    speed_mps = _as_float(value)
    if speed_mps is None:
        return None
    return round(speed_mps * 3.6, 1)


class WeatherProvider(Protocol):
    """Protocol allowing clean mocking of Open-Meteo in automated tests."""

    async def fetch_forecast(
        self,
        *,
        latitude: float,
        longitude: float,
        forecast_hours: int,
        forecast_days: int,
        refresh: bool = False,
    ) -> RawOpenMeteoBundle:
        """Fetch live or non-expired cached forecast data for coordinates."""
        ...


class OpenMeteoWeatherService:
    """Client for Open-Meteo public forecast API with short-lived TTL cache."""

    def __init__(self, settings: Settings) -> None:
        self.settings = settings

    @staticmethod
    def _parse_payload(
        payload: dict[str, Any],
        *,
        requested_lat: float,
        requested_lon: float,
        forecast_hours: int,
        forecast_days: int,
        fetched_at: datetime,
        expires_at: datetime,
        cache_hit: bool,
    ) -> RawOpenMeteoBundle:
        if not isinstance(payload, dict) or payload.get("error") is True:
            raise AppError(
                code="WEATHER_PROVIDER_UNAVAILABLE",
                message="Weather provider returned an invalid forecast payload.",
                status_code=502,
            )

        tz_name = str(payload.get("timezone") or "UTC")
        tz_abbr = payload.get("timezone_abbreviation")
        tz_abbr_str = str(tz_abbr) if tz_abbr is not None else None

        current_raw = payload.get("current") if isinstance(payload.get("current"), dict) else {}
        current_code = _as_int(current_raw.get("weather_code"))
        cur_cond_key, cur_cond_label = map_wmo_code(current_code)

        current = CurrentWeatherData(
            timestamp=str(current_raw["time"]) if current_raw.get("time") is not None else None,
            temperature_c=_as_float(current_raw.get("temperature_2m")),
            relative_humidity_pct=_as_int(current_raw.get("relative_humidity_2m")),
            precipitation_mm=_as_float(current_raw.get("precipitation")),
            wind_speed_kmh=_as_float(current_raw.get("wind_speed_10m")),
            wind_gusts_kmh=_as_float(current_raw.get("wind_gusts_10m")),
            weather_code=current_code,
            condition_key=cur_cond_key,
            condition_label=cur_cond_label,
        )

        hourly_raw = payload.get("hourly") if isinstance(payload.get("hourly"), dict) else {}
        hourly_times = hourly_raw.get("time") if isinstance(hourly_raw.get("time"), list) else []
        hourly: list[HourlyWeatherPoint] = []
        for idx, ts in enumerate(hourly_times[:forecast_hours]):
            code = _as_int(_series_value(hourly_raw.get("weather_code"), idx))
            cond_key, cond_label = map_wmo_code(code)
            hourly.append(
                HourlyWeatherPoint(
                    timestamp=str(ts),
                    temperature_c=_as_float(_series_value(hourly_raw.get("temperature_2m"), idx)),
                    relative_humidity_pct=_as_int(
                        _series_value(hourly_raw.get("relative_humidity_2m"), idx)
                    ),
                    precipitation_probability_pct=_as_int(
                        _series_value(hourly_raw.get("precipitation_probability"), idx)
                    ),
                    precipitation_mm=_as_float(_series_value(hourly_raw.get("precipitation"), idx)),
                    wind_speed_kmh=_as_float(_series_value(hourly_raw.get("wind_speed_10m"), idx)),
                    wind_gusts_kmh=_as_float(_series_value(hourly_raw.get("wind_gusts_10m"), idx)),
                    weather_code=code,
                    condition_key=cond_key,
                    condition_label=cond_label,
                )
            )

        daily_raw = payload.get("daily") if isinstance(payload.get("daily"), dict) else {}
        daily_dates = daily_raw.get("time") if isinstance(daily_raw.get("time"), list) else []
        daily: list[DailyWeatherPoint] = []
        for idx, day_str in enumerate(daily_dates[:forecast_days]):
            code = _as_int(_series_value(daily_raw.get("weather_code"), idx))
            cond_key, cond_label = map_wmo_code(code)
            daily.append(
                DailyWeatherPoint(
                    date=str(day_str),
                    temperature_max_c=_as_float(
                        _series_value(daily_raw.get("temperature_2m_max"), idx)
                    ),
                    temperature_min_c=_as_float(
                        _series_value(daily_raw.get("temperature_2m_min"), idx)
                    ),
                    precipitation_probability_max_pct=_as_int(
                        _series_value(daily_raw.get("precipitation_probability_max"), idx)
                    ),
                    precipitation_sum_mm=_as_float(
                        _series_value(daily_raw.get("precipitation_sum"), idx)
                    ),
                    wind_speed_max_kmh=_as_float(
                        _series_value(daily_raw.get("wind_speed_10m_max"), idx)
                    ),
                    wind_gusts_max_kmh=_as_float(
                        _series_value(daily_raw.get("wind_gusts_10m_max"), idx)
                    ),
                    weather_code=code,
                    condition_key=cond_key,
                    condition_label=cond_label,
                )
            )

        return RawOpenMeteoBundle(
            timezone=tz_name,
            timezone_abbreviation=tz_abbr_str,
            latitude=round(_as_float(payload.get("latitude")) or requested_lat, 4),
            longitude=round(_as_float(payload.get("longitude")) or requested_lon, 4),
            fetched_at=fetched_at,
            expires_at=expires_at,
            cache_hit=cache_hit,
            current=current,
            hourly=hourly,
            daily=daily,
            provider="open-meteo",
        )

    @staticmethod
    def _parse_met_no_payload(
        payload: dict[str, Any],
        *,
        requested_lat: float,
        requested_lon: float,
        forecast_hours: int,
        forecast_days: int,
        fetched_at: datetime,
        expires_at: datetime,
        cache_hit: bool,
    ) -> RawOpenMeteoBundle:
        properties = payload.get("properties") if isinstance(payload, dict) else None
        timeseries = properties.get("timeseries") if isinstance(properties, dict) else None
        if not isinstance(timeseries, list) or len(timeseries) == 0:
            raise AppError(
                code="WEATHER_PROVIDER_UNAVAILABLE",
                message="Fallback weather provider returned an invalid forecast payload.",
                status_code=502,
            )

        hourly: list[HourlyWeatherPoint] = []
        daily_temps: dict[str, list[float]] = defaultdict(list)
        daily_winds: dict[str, list[float]] = defaultdict(list)
        daily_gusts: dict[str, list[float]] = defaultdict(list)
        daily_precips: dict[str, float] = defaultdict(float)
        daily_codes: dict[str, list[int]] = defaultdict(list)
        ordered_dates: list[str] = []

        current_point: CurrentWeatherData | None = None

        for idx, entry in enumerate(timeseries):
            if not isinstance(entry, dict):
                continue
            raw_time = entry.get("time")
            data = entry.get("data")
            if not isinstance(raw_time, str) or not isinstance(data, dict):
                continue

            try:
                utc_dt = datetime.fromisoformat(raw_time.replace("Z", "+00:00"))
            except ValueError:
                continue
            local_dt = utc_dt.astimezone(_IST_TZ)
            local_ts = local_dt.strftime("%Y-%m-%dT%H:%M")
            day_str = local_dt.strftime("%Y-%m-%d")

            instant_details = (
                data.get("instant", {}).get("details", {})
                if isinstance(data.get("instant"), dict)
                else {}
            )
            temp_c = _as_float(instant_details.get("air_temperature"))
            humidity_pct = _as_int(instant_details.get("relative_humidity"))
            wind_kmh = _mps_to_kmh(instant_details.get("wind_speed"))
            gust_kmh = _mps_to_kmh(instant_details.get("wind_speed_of_gust"))

            next_1h = data.get("next_1_hours") if isinstance(data.get("next_1_hours"), dict) else None
            next_6h = data.get("next_6_hours") if isinstance(data.get("next_6_hours"), dict) else None
            next_12h = data.get("next_12_hours") if isinstance(data.get("next_12_hours"), dict) else None

            period = next_1h or next_6h or next_12h or {}
            symbol = (
                period.get("summary", {}).get("symbol_code")
                if isinstance(period.get("summary"), dict)
                else None
            )
            wmo_code = map_met_no_symbol_to_wmo(symbol if isinstance(symbol, str) else None)
            cond_key, cond_label = map_wmo_code(wmo_code)

            precip_1h = (
                _as_float(next_1h.get("details", {}).get("precipitation_amount"))
                if next_1h and isinstance(next_1h.get("details"), dict)
                else None
            )
            precip_6h = (
                _as_float(next_6h.get("details", {}).get("precipitation_amount"))
                if next_6h and isinstance(next_6h.get("details"), dict)
                else None
            )
            precip_mm = precip_1h if precip_1h is not None else precip_6h

            if idx == 0:
                current_point = CurrentWeatherData(
                    timestamp=local_ts,
                    temperature_c=round(temp_c, 1) if temp_c is not None else None,
                    relative_humidity_pct=humidity_pct,
                    precipitation_mm=round(precip_mm, 1) if precip_mm is not None else None,
                    wind_speed_kmh=wind_kmh,
                    wind_gusts_kmh=gust_kmh,
                    weather_code=wmo_code,
                    condition_key=cond_key,
                    condition_label=cond_label,
                )

            if len(hourly) < forecast_hours:
                hourly.append(
                    HourlyWeatherPoint(
                        timestamp=local_ts,
                        temperature_c=round(temp_c, 1) if temp_c is not None else None,
                        relative_humidity_pct=humidity_pct,
                        precipitation_probability_pct=None,
                        precipitation_mm=round(precip_mm, 1) if precip_mm is not None else None,
                        wind_speed_kmh=wind_kmh,
                        wind_gusts_kmh=gust_kmh,
                        weather_code=wmo_code,
                        condition_key=cond_key,
                        condition_label=cond_label,
                    )
                )

            if day_str not in daily_temps and len(ordered_dates) < forecast_days:
                ordered_dates.append(day_str)
            if day_str in ordered_dates:
                if temp_c is not None:
                    daily_temps[day_str].append(temp_c)
                if wind_kmh is not None:
                    daily_winds[day_str].append(wind_kmh)
                if gust_kmh is not None:
                    daily_gusts[day_str].append(gust_kmh)
                if precip_1h is not None:
                    daily_precips[day_str] += precip_1h
                elif precip_6h is not None:
                    daily_precips[day_str] += precip_6h
                if wmo_code is not None:
                    daily_codes[day_str].append(wmo_code)

        if current_point is None:
            raise AppError(
                code="WEATHER_PROVIDER_UNAVAILABLE",
                message="Fallback weather provider returned no usable forecast entries.",
                status_code=502,
            )

        daily: list[DailyWeatherPoint] = []
        for day_str in ordered_dates:
            temps = daily_temps.get(day_str, [])
            winds = daily_winds.get(day_str, [])
            gusts = daily_gusts.get(day_str, [])
            codes = daily_codes.get(day_str, [])
            rep_code = max(codes) if codes else None
            cond_key, cond_label = map_wmo_code(rep_code)
            daily.append(
                DailyWeatherPoint(
                    date=day_str,
                    temperature_max_c=round(max(temps), 1) if temps else None,
                    temperature_min_c=round(min(temps), 1) if temps else None,
                    precipitation_probability_max_pct=None,
                    precipitation_sum_mm=round(daily_precips.get(day_str, 0.0), 1),
                    wind_speed_max_kmh=round(max(winds), 1) if winds else None,
                    wind_gusts_max_kmh=round(max(gusts), 1) if gusts else None,
                    weather_code=rep_code,
                    condition_key=cond_key,
                    condition_label=cond_label,
                )
            )

        return RawOpenMeteoBundle(
            timezone="Asia/Kolkata",
            timezone_abbreviation="IST",
            latitude=round(requested_lat, 4),
            longitude=round(requested_lon, 4),
            fetched_at=fetched_at,
            expires_at=expires_at,
            cache_hit=cache_hit,
            current=current_point,
            hourly=hourly,
            daily=daily,
            provider="met-no",
        )

    async def _fetch_open_meteo(
        self,
        *,
        latitude: float,
        longitude: float,
        forecast_hours: int,
        forecast_days: int,
        ttl: int,
    ) -> RawOpenMeteoBundle:
        params = {
            "latitude": f"{latitude:.4f}",
            "longitude": f"{longitude:.4f}",
            "timezone": "auto",
            "forecast_days": str(forecast_days),
            "current": (
                "temperature_2m,relative_humidity_2m,precipitation,"
                "weather_code,wind_speed_10m,wind_gusts_10m"
            ),
            "hourly": (
                "temperature_2m,relative_humidity_2m,precipitation_probability,"
                "precipitation,weather_code,wind_speed_10m,wind_gusts_10m"
            ),
            "daily": (
                "weather_code,temperature_2m_max,temperature_2m_min,"
                "precipitation_sum,precipitation_probability_max,"
                "wind_speed_10m_max,wind_gusts_10m_max"
            ),
        }

        try:
            async with httpx.AsyncClient(
                timeout=self.settings.weather_timeout_seconds
            ) as client:
                response = await client.get(
                    self.settings.open_meteo_base_url,
                    params=params,
                )
        except httpx.TimeoutException as exc:
            logger.warning("Open-Meteo weather request timed out")
            raise AppError(
                code="WEATHER_TIMEOUT",
                message="Weather service timed out. Please try again in a moment.",
                status_code=504,
            ) from exc
        except httpx.HTTPError as exc:
            logger.error("Open-Meteo request failed err=%s", exc.__class__.__name__)
            raise AppError(
                code="WEATHER_PROVIDER_UNAVAILABLE",
                message="Unable to reach the weather forecast provider right now.",
                status_code=502,
            ) from exc

        if response.status_code == 429:
            raise AppError(
                code="WEATHER_RATE_LIMITED",
                message="Weather provider rate limit reached. Please retry shortly.",
                status_code=429,
            )
        if response.status_code >= 400:
            logger.error("Open-Meteo returned HTTP %s", response.status_code)
            raise AppError(
                code="WEATHER_PROVIDER_UNAVAILABLE",
                message="Weather forecast provider is currently unavailable.",
                status_code=502,
            )

        try:
            payload = response.json()
        except ValueError as exc:
            raise AppError(
                code="WEATHER_INVALID_RESPONSE",
                message="Weather provider returned an unreadable response.",
                status_code=502,
            ) from exc

        fetched_at = datetime.now(timezone.utc)
        expires_at = fetched_at + timedelta(seconds=ttl)

        return self._parse_payload(
            payload,
            requested_lat=latitude,
            requested_lon=longitude,
            forecast_hours=forecast_hours,
            forecast_days=forecast_days,
            fetched_at=fetched_at,
            expires_at=expires_at,
            cache_hit=False,
        )

    async def _fetch_met_no_fallback(
        self,
        *,
        latitude: float,
        longitude: float,
        forecast_hours: int,
        forecast_days: int,
        ttl: int,
    ) -> RawOpenMeteoBundle:
        params = {
            "lat": f"{latitude:.4f}",
            "lon": f"{longitude:.4f}",
        }
        headers = {
            "User-Agent": self.settings.met_no_user_agent,
            "Accept": "application/json",
        }
        async with httpx.AsyncClient(
            timeout=self.settings.weather_timeout_seconds,
            headers=headers,
        ) as client:
            response = await client.get(
                self.settings.met_no_base_url,
                params=params,
            )

        if response.status_code >= 400:
            raise AppError(
                code="WEATHER_PROVIDER_UNAVAILABLE",
                message="Fallback weather provider returned an HTTP error.",
                status_code=502,
            )

        payload = response.json()
        fetched_at = datetime.now(timezone.utc)
        expires_at = fetched_at + timedelta(seconds=ttl)

        return self._parse_met_no_payload(
            payload,
            requested_lat=latitude,
            requested_lon=longitude,
            forecast_hours=forecast_hours,
            forecast_days=forecast_days,
            fetched_at=fetched_at,
            expires_at=expires_at,
            cache_hit=False,
        )

    async def fetch_forecast(
        self,
        *,
        latitude: float,
        longitude: float,
        forecast_hours: int,
        forecast_days: int,
        refresh: bool = False,
    ) -> RawOpenMeteoBundle:
        """Fetch Open-Meteo forecast with short-lived TTL cache and MET Norway fallback."""
        ttl = max(0, int(self.settings.weather_cache_ttl_seconds))
        cache_key = (
            round(latitude, 2),
            round(longitude, 2),
            forecast_hours,
            forecast_days,
        )

        now_mono = time.monotonic()
        if not refresh and ttl > 0:
            cached = _WEATHER_CACHE.get(cache_key)
            if cached is not None and cached.expires_monotonic > now_mono:
                return RawOpenMeteoBundle(
                    timezone=cached.bundle.timezone,
                    timezone_abbreviation=cached.bundle.timezone_abbreviation,
                    latitude=cached.bundle.latitude,
                    longitude=cached.bundle.longitude,
                    fetched_at=cached.bundle.fetched_at,
                    expires_at=cached.bundle.expires_at,
                    cache_hit=True,
                    current=cached.bundle.current,
                    hourly=cached.bundle.hourly,
                    daily=cached.bundle.daily,
                    provider=cached.bundle.provider,
                )

        try:
            bundle = await self._fetch_open_meteo(
                latitude=latitude,
                longitude=longitude,
                forecast_hours=forecast_hours,
                forecast_days=forecast_days,
                ttl=ttl,
            )
        except AppError as primary_err:
            if not self.settings.met_no_fallback_enabled:
                raise
            logger.warning(
                "Primary Open-Meteo failed (%s); attempting MET Norway fallback",
                primary_err.code,
            )
            try:
                bundle = await self._fetch_met_no_fallback(
                    latitude=latitude,
                    longitude=longitude,
                    forecast_hours=forecast_hours,
                    forecast_days=forecast_days,
                    ttl=ttl,
                )
            except Exception as fallback_err:  # noqa: BLE001
                logger.warning(
                    "MET Norway fallback failed (%s); raising primary error",
                    fallback_err.__class__.__name__,
                )
                raise primary_err from fallback_err

        if ttl > 0:
            if len(_WEATHER_CACHE) >= _MAX_CACHE_ENTRIES:
                _WEATHER_CACHE.clear()
            _WEATHER_CACHE[cache_key] = _CacheEntry(
                bundle=bundle,
                expires_monotonic=now_mono + ttl,
            )

        return bundle


def get_weather_service(settings: Settings | None = None) -> OpenMeteoWeatherService:
    """FastAPI dependency returning configured OpenMeteoWeatherService."""
    return OpenMeteoWeatherService(settings or get_settings())
