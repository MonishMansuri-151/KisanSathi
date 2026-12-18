"""Tests for Phase 9 Open-Meteo weather endpoints, spray window, disease risk, and caching."""

from datetime import datetime, timezone
from typing import Any

from fastapi.testclient import TestClient
import httpx
import pytest

from api.index import app
from _app.core.config import Settings, get_settings
from _app.data.districts import resolve_district
from _app.routers.weather import _weather_provider_dep
from _app.schemas.weather import (
    CurrentWeatherData,
    DailyWeatherPoint,
    HourlyWeatherPoint,
)
from _app.services.disease_risk_service import build_disease_risk_assessment
from _app.services.spray_window_service import build_spray_window_summary
from _app.services.weather_service import (
    OpenMeteoWeatherService,
    RawOpenMeteoBundle,
    clear_weather_cache,
)

client = TestClient(app, raise_server_exceptions=False)


def _sample_open_meteo_json(
    *,
    temp: float = 24.0,
    humidity: int = 48,
    wind: float = 7.0,
    gusts: float = 11.0,
    precip: float = 0.0,
    rain_prob: int = 10,
    weather_code: int = 1,
) -> dict[str, Any]:
    hourly_times = [f"2026-12-18T{h:02d}:00" for h in range(24)] + [
        f"2026-12-19T{h:02d}:00" for h in range(24)
    ]
    return {
        "latitude": 26.9124,
        "longitude": 75.7873,
        "timezone": "Asia/Kolkata",
        "timezone_abbreviation": "IST",
        "current": {
            "time": "2026-12-18T08:00",
            "temperature_2m": temp,
            "relative_humidity_2m": humidity,
            "precipitation": precip,
            "weather_code": weather_code,
            "wind_speed_10m": wind,
            "wind_gusts_10m": gusts,
        },
        "hourly": {
            "time": hourly_times,
            "temperature_2m": [temp] * 48,
            "relative_humidity_2m": [humidity] * 48,
            "precipitation_probability": [rain_prob] * 48,
            "precipitation": [precip] * 48,
            "weather_code": [weather_code] * 48,
            "wind_speed_10m": [wind] * 48,
            "wind_gusts_10m": [gusts] * 48,
        },
        "daily": {
            "time": [f"2026-12-{18 + d:02d}" for d in range(7)],
            "weather_code": [weather_code] * 7,
            "temperature_2m_max": [temp + 4] * 7,
            "temperature_2m_min": [temp - 6] * 7,
            "precipitation_sum": [precip] * 7,
            "precipitation_probability_max": [rain_prob] * 7,
            "wind_speed_10m_max": [wind + 2] * 7,
            "wind_gusts_10m_max": [gusts + 2] * 7,
        },
    }


@pytest.fixture(autouse=True)
def cleanup_weather_state():
    app.dependency_overrides.clear()
    clear_weather_cache()
    yield
    app.dependency_overrides.clear()
    clear_weather_cache()


def test_districts_endpoint_and_lookup() -> None:
    resp = client.get("/api/v1/weather/districts")
    assert resp.status_code == 200
    items = resp.json()
    assert len(items) >= 15
    codes = {item["code"] for item in items}
    assert {"jaipur", "jodhpur", "sikar", "bikaner", "kota"}.issubset(codes)

    entry = resolve_district("Sri Ganganagar")
    assert entry.code == "sri_ganganagar"
    assert entry.state_code == "RJ"


def test_weather_coordinate_and_duration_validation() -> None:
    resp_missing = client.get("/api/v1/weather/current")
    assert resp_missing.status_code == 400
    assert resp_missing.json()["error"]["code"] == "LOCATION_REQUIRED"

    resp_unknown_dist = client.get("/api/v1/weather/current", params={"district": "atlantis"})
    assert resp_unknown_dist.status_code == 400
    assert resp_unknown_dist.json()["error"]["code"] == "UNKNOWN_DISTRICT"

    resp_partial = client.get("/api/v1/weather/current", params={"latitude": 26.9})
    assert resp_partial.status_code == 400
    assert resp_partial.json()["error"]["code"] == "INVALID_COORDINATES"

    resp_oob = client.get(
        "/api/v1/weather/forecast",
        params={"latitude": 95.0, "longitude": 75.8},
    )
    assert resp_oob.status_code == 400
    assert resp_oob.json()["error"]["code"] == "INVALID_COORDINATES"

    resp_hours = client.get(
        "/api/v1/weather/forecast",
        params={"district": "jaipur", "hours": 72},
    )
    assert resp_hours.status_code == 400
    assert resp_hours.json()["error"]["code"] == "INVALID_FORECAST_DURATION"

    resp_days = client.get(
        "/api/v1/weather/forecast",
        params={"district": "jaipur", "days": 14},
    )
    assert resp_days.status_code == 400
    assert resp_days.json()["error"]["code"] == "INVALID_FORECAST_DURATION"


def test_open_meteo_parsing_and_cache_behavior(monkeypatch: pytest.MonkeyPatch) -> None:
    http_calls: list[dict[str, Any]] = []

    class DummyAsyncClient:
        def __init__(self, **_kwargs: Any) -> None:
            pass

        async def __aenter__(self) -> "DummyAsyncClient":
            return self

        async def __aexit__(self, *_args: Any) -> None:
            return None

        async def get(self, url: str, params: dict[str, str]) -> httpx.Response:
            http_calls.append({"url": url, "params": params})
            req = httpx.Request("GET", url, params=params)
            return httpx.Response(200, request=req, json=_sample_open_meteo_json())

    monkeypatch.setattr("httpx.AsyncClient", DummyAsyncClient)

    settings = Settings(weather_cache_ttl_seconds=300, _env_file=None)  # type: ignore[call-arg]
    service = OpenMeteoWeatherService(settings)
    app.dependency_overrides[get_settings] = lambda: settings
    app.dependency_overrides[_weather_provider_dep] = lambda: service

    first = client.get("/api/v1/weather/forecast", params={"district": "jaipur"})
    assert first.status_code == 200
    body1 = first.json()
    assert body1["location_name"] == "Jaipur, Rajasthan"
    assert body1["timezone"] == "Asia/Kolkata"
    assert body1["cache_hit"] is False
    assert body1["current"]["condition_key"] == "partly_cloudy"
    assert body1["spray_window"]["current_status"] == "favorable_weather"
    assert len(body1["hourly"]) == 48
    assert len(body1["daily"]) == 7
    assert len(http_calls) == 1

    # Second call hits in-memory TTL cache without calling Open-Meteo again.
    second = client.get("/api/v1/weather/forecast", params={"district": "jaipur"})
    assert second.status_code == 200
    assert second.json()["cache_hit"] is True
    assert len(http_calls) == 1

    # Explicit refresh=true bypasses cache.
    refreshed = client.get(
        "/api/v1/weather/forecast",
        params={"district": "jaipur", "refresh": "true"},
    )
    assert refreshed.status_code == 200
    assert refreshed.json()["cache_hit"] is False
    assert len(http_calls) == 2


def test_open_meteo_timeout_and_provider_errors(monkeypatch: pytest.MonkeyPatch) -> None:
    def make_client(mode: str):
        class ErrorClient:
            def __init__(self, **_kwargs: Any) -> None:
                pass

            async def __aenter__(self) -> "ErrorClient":
                return self

            async def __aexit__(self, *_args: Any) -> None:
                return None

            async def get(self, url: str, params: dict[str, str]) -> httpx.Response:
                req = httpx.Request("GET", url, params=params)
                if mode == "timeout":
                    raise httpx.ReadTimeout("timeout", request=req)
                if mode == "rate_limit":
                    return httpx.Response(429, request=req, json={"reason": "rate limit"})
                return httpx.Response(503, request=req, text="down")

        return ErrorClient

    settings = Settings(weather_cache_ttl_seconds=0, _env_file=None)  # type: ignore[call-arg]
    service = OpenMeteoWeatherService(settings)
    app.dependency_overrides[get_settings] = lambda: settings
    app.dependency_overrides[_weather_provider_dep] = lambda: service

    monkeypatch.setattr("httpx.AsyncClient", make_client("timeout"))
    r_timeout = client.get("/api/v1/weather/current", params={"district": "sikar"})
    assert r_timeout.status_code == 504
    assert r_timeout.json()["error"]["code"] == "WEATHER_TIMEOUT"

    monkeypatch.setattr("httpx.AsyncClient", make_client("rate_limit"))
    r_rl = client.get("/api/v1/weather/current", params={"district": "sikar"})
    assert r_rl.status_code == 429
    assert r_rl.json()["error"]["code"] == "WEATHER_RATE_LIMITED"

    monkeypatch.setattr("httpx.AsyncClient", make_client("down"))
    r_down = client.get("/api/v1/weather/current", params={"district": "sikar"})
    assert r_down.status_code == 502
    assert r_down.json()["error"]["code"] == "WEATHER_PROVIDER_UNAVAILABLE"


def test_spray_window_thresholds_and_missing_fields() -> None:
    settings = Settings(_env_file=None)  # type: ignore[call-arg]

    missing_current = CurrentWeatherData(temperature_c=None, wind_speed_kmh=None)
    missing_summary = build_spray_window_summary(
        current=missing_current,
        hourly=[],
        settings=settings,
    )
    assert missing_summary.current_status == "insufficient_data"
    assert "missing" in missing_summary.current_reasons[0].lower()

    hourly = [
        HourlyWeatherPoint(
            timestamp="2026-12-18T07:00",
            temperature_c=23.0,
            wind_speed_kmh=7.5,
            wind_gusts_kmh=10.0,
            precipitation_probability_pct=10,
            precipitation_mm=0.0,
        ),
        HourlyWeatherPoint(
            timestamp="2026-12-18T11:00",
            temperature_c=33.0,
            wind_speed_kmh=12.0,
            wind_gusts_kmh=16.0,
            precipitation_probability_pct=35,
            precipitation_mm=0.0,
        ),
        HourlyWeatherPoint(
            timestamp="2026-12-18T15:00",
            temperature_c=38.0,
            wind_speed_kmh=19.0,
            wind_gusts_kmh=26.0,
            precipitation_probability_pct=65,
            precipitation_mm=2.0,
        ),
    ]
    current_ok = CurrentWeatherData(
        temperature_c=23.0,
        wind_speed_kmh=7.5,
        wind_gusts_kmh=10.0,
        precipitation_mm=0.0,
    )
    summary = build_spray_window_summary(
        current=current_ok,
        hourly=hourly,
        settings=settings,
    )
    assert summary.current_status == "favorable_weather"
    assert summary.slots[0].status == "favorable_weather"
    assert summary.slots[1].status == "caution"
    assert summary.slots[2].status == "unfavorable_weather"
    assert "does not replace pesticide label instructions" in summary.label_override_notice.lower()


def test_disease_risk_levels_and_honest_disclaimers() -> None:
    settings = Settings(_env_file=None)  # type: ignore[call-arg]

    empty_risk = build_disease_risk_assessment(
        current=CurrentWeatherData(),
        hourly=[],
        settings=settings,
        crop_selected="Tomato",
    )
    assert empty_risk.risk_level == "insufficient_data"
    assert empty_risk.is_crop_specific is False

    humid_hours = [
        HourlyWeatherPoint(
            timestamp=f"2026-12-18T{h:02d}:00",
            temperature_c=24.0,
            relative_humidity_pct=86,
            precipitation_mm=0.5,
        )
        for h in range(10)
    ]
    high_risk = build_disease_risk_assessment(
        current=CurrentWeatherData(temperature_c=24.0, relative_humidity_pct=86, precipitation_mm=0.5),
        hourly=humid_hours,
        settings=settings,
        crop_selected="Tomato",
    )
    assert high_risk.risk_level == "high"
    assert high_risk.is_crop_specific is False
    assert high_risk.crop_selected == "Tomato"
    assert "does not confirm crop disease" in high_risk.disclaimer.lower()
    assert len(high_risk.relevant_weather_factors) == 3

    dry_hours = [
        HourlyWeatherPoint(
            timestamp=f"2026-12-18T{h:02d}:00",
            temperature_c=31.0,
            relative_humidity_pct=28,
            precipitation_mm=0.0,
        )
        for h in range(10)
    ]
    low_risk = build_disease_risk_assessment(
        current=CurrentWeatherData(temperature_c=31.0, relative_humidity_pct=28, precipitation_mm=0.0),
        hourly=dry_hours,
        settings=settings,
    )
    assert low_risk.risk_level == "low"


def test_weather_rejects_bad_bearer_scheme_but_allows_guest() -> None:
    class StubProvider:
        async def fetch_forecast(self, **_kwargs: Any) -> RawOpenMeteoBundle:
            now = datetime.now(timezone.utc)
            return RawOpenMeteoBundle(
                timezone="Asia/Kolkata",
                timezone_abbreviation="IST",
                latitude=26.91,
                longitude=75.78,
                fetched_at=now,
                expires_at=now,
                cache_hit=False,
                current=CurrentWeatherData(temperature_c=25.0, relative_humidity_pct=45, wind_speed_kmh=6.0),
                hourly=[
                    HourlyWeatherPoint(
                        timestamp="2026-12-18T09:00",
                        temperature_c=25.0,
                        relative_humidity_pct=45,
                        precipitation_probability_pct=10,
                        precipitation_mm=0.0,
                        wind_speed_kmh=6.0,
                    )
                ],
                daily=[DailyWeatherPoint(date="2026-12-18", temperature_max_c=28.0, temperature_min_c=14.0)],
            )

    app.dependency_overrides[_weather_provider_dep] = lambda: StubProvider()

    guest_resp = client.get("/api/v1/weather/current", params={"district": "jaipur"})
    assert guest_resp.status_code == 200

    bad_auth = client.get(
        "/api/v1/weather/current",
        headers={"Authorization": "Basic dXNlcjpwYXNz"},
        params={"district": "jaipur"},
    )
    assert bad_auth.status_code == 401


def test_open_meteo_429_falls_back_to_met_no(monkeypatch: pytest.MonkeyPatch) -> None:
    sample_met_no = {
        "properties": {
            "timeseries": [
                {
                    "time": "2026-12-18T04:00:00Z",
                    "data": {
                        "instant": {
                            "details": {
                                "air_temperature": 21.5,
                                "relative_humidity": 52.0,
                                "wind_speed": 2.0,
                            }
                        },
                        "next_1_hours": {
                            "summary": {"symbol_code": "fair_day"},
                            "details": {"precipitation_amount": 0.0},
                        },
                    },
                },
                {
                    "time": "2026-12-18T05:00:00Z",
                    "data": {
                        "instant": {
                            "details": {
                                "air_temperature": 23.0,
                                "relative_humidity": 48.0,
                                "wind_speed": 2.5,
                            }
                        },
                        "next_1_hours": {
                            "summary": {"symbol_code": "partlycloudy_day"},
                            "details": {"precipitation_amount": 0.0},
                        },
                    },
                },
            ]
        }
    }

    class FallbackClient:
        def __init__(self, **_kwargs: Any) -> None:
            pass

        async def __aenter__(self) -> "FallbackClient":
            return self

        async def __aexit__(self, *_args: Any) -> None:
            return None

        async def get(self, url: str, params: dict[str, str]) -> httpx.Response:
            req = httpx.Request("GET", url, params=params)
            if "open-meteo.com" in url:
                return httpx.Response(429, request=req, json={"error": True, "reason": "rate limit"})
            return httpx.Response(200, request=req, json=sample_met_no)

    monkeypatch.setattr("httpx.AsyncClient", FallbackClient)

    settings = Settings(weather_cache_ttl_seconds=300, _env_file=None)  # type: ignore[call-arg]
    service = OpenMeteoWeatherService(settings)
    app.dependency_overrides[get_settings] = lambda: settings
    app.dependency_overrides[_weather_provider_dep] = lambda: service

    resp = client.get("/api/v1/weather/forecast", params={"district": "jaipur", "hours": 48, "days": 7})
    assert resp.status_code == 200
    body = resp.json()
    assert body["provider"] == "met-no"
    assert body["current"]["temperature_c"] == 21.5
    assert body["current"]["wind_speed_kmh"] == 7.2
    assert body["spray_window"]["current_status"] == "favorable_weather"
    assert len(body["hourly"]) == 2
    assert len(body["daily"]) == 1
