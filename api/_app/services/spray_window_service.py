"""Configurable screening heuristic for general spray weather conditions."""

from _app.core.config import Settings
from _app.schemas.weather import (
    CurrentWeatherData,
    HourlyWeatherPoint,
    SprayStatus,
    SprayThresholdsUsed,
    SprayWindowSlot,
    SprayWindowSummary,
)


def _evaluate_slot_metrics(
    *,
    temperature_c: float | None,
    wind_speed_kmh: float | None,
    wind_gusts_kmh: float | None,
    rain_prob_pct: int | None,
    precip_mm: float | None,
    settings: Settings,
) -> tuple[SprayStatus, list[str]]:
    """Classify a single point using transparent screening thresholds."""
    missing: list[str] = []
    if wind_speed_kmh is None:
        missing.append("wind speed")
    if temperature_c is None:
        missing.append("temperature")
    if rain_prob_pct is None and precip_mm is None:
        missing.append("rain forecast")

    if missing:
        return (
            "insufficient_data",
            [
                f"Cannot screen spray conditions because required forecast data is missing ({', '.join(missing)})."
            ],
        )

    assert wind_speed_kmh is not None
    assert temperature_c is not None

    unfavorable_reasons: list[str] = []
    caution_reasons: list[str] = []

    if wind_speed_kmh > settings.spray_wind_caution_max_kmh:
        unfavorable_reasons.append(
            f"High wind speed ({wind_speed_kmh:.1f} km/h > {settings.spray_wind_caution_max_kmh:.0f} km/h) increases spray drift risk."
        )
    elif wind_speed_kmh > settings.spray_wind_preferred_max_kmh:
        caution_reasons.append(
            f"Moderate wind ({wind_speed_kmh:.1f} km/h > preferred {settings.spray_wind_preferred_max_kmh:.0f} km/h); check label drift limits."
        )

    if wind_gusts_kmh is not None:
        if wind_gusts_kmh > settings.spray_gust_caution_max_kmh:
            unfavorable_reasons.append(
                f"Strong wind gusts ({wind_gusts_kmh:.1f} km/h > {settings.spray_gust_caution_max_kmh:.0f} km/h) can cause uneven coverage."
            )
        elif wind_gusts_kmh > settings.spray_wind_caution_max_kmh:
            caution_reasons.append(
                f"Noticeable wind gusts ({wind_gusts_kmh:.1f} km/h); monitor field wind before spraying."
            )

    if precip_mm is not None and precip_mm > settings.spray_precip_max_mm:
        unfavorable_reasons.append(
            f"Expected rainfall ({precip_mm:.1f} mm) may wash away application."
        )

    if rain_prob_pct is not None:
        if rain_prob_pct > settings.spray_rain_prob_caution_max_pct:
            unfavorable_reasons.append(
                f"High rain probability ({rain_prob_pct}% > {settings.spray_rain_prob_caution_max_pct}%)."
            )
        elif rain_prob_pct > settings.spray_rain_prob_preferred_max_pct:
            caution_reasons.append(
                f"Moderate rain chance ({rain_prob_pct}% > preferred {settings.spray_rain_prob_preferred_max_pct}%)."
            )

    if temperature_c >= settings.spray_temp_unfavorable_max_c:
        unfavorable_reasons.append(
            f"High heat ({temperature_c:.1f}°C >= {settings.spray_temp_unfavorable_max_c:.0f}°C) increases rapid evaporation and crop stress."
        )
    elif temperature_c >= settings.spray_temp_caution_max_c:
        caution_reasons.append(
            f"Warm temperature ({temperature_c:.1f}°C >= {settings.spray_temp_caution_max_c:.0f}°C); avoid peak midday heat."
        )
    elif temperature_c < settings.spray_temp_min_c:
        caution_reasons.append(
            f"Cool temperature ({temperature_c:.1f}°C < {settings.spray_temp_min_c:.0f}°C) may slow uptake."
        )

    if unfavorable_reasons:
        return "unfavorable_weather", unfavorable_reasons + caution_reasons
    if caution_reasons:
        return "caution", caution_reasons

    rain_desc = f"{rain_prob_pct}% rain chance" if rain_prob_pct is not None else f"{precip_mm:.1f} mm rain"
    return (
        "favorable_weather",
        [
            (
                f"Wind ({wind_speed_kmh:.1f} km/h), temperature ({temperature_c:.1f}°C), "
                f"and {rain_desc} appear within preliminary general screening limits."
            )
        ],
    )


def build_spray_window_summary(
    *,
    current: CurrentWeatherData,
    hourly: list[HourlyWeatherPoint],
    settings: Settings,
) -> SprayWindowSummary:
    """Evaluate current conditions and up to 48 hourly forecast slots for spray screening."""
    first_hour = hourly[0] if hourly else None
    current_rain_prob = first_hour.precipitation_probability_pct if first_hour else None

    current_status, current_reasons = _evaluate_slot_metrics(
        temperature_c=current.temperature_c,
        wind_speed_kmh=current.wind_speed_kmh,
        wind_gusts_kmh=current.wind_gusts_kmh,
        rain_prob_pct=current_rain_prob,
        precip_mm=current.precipitation_mm,
        settings=settings,
    )

    slots: list[SprayWindowSlot] = []
    for point in hourly[:48]:
        status, reasons = _evaluate_slot_metrics(
            temperature_c=point.temperature_c,
            wind_speed_kmh=point.wind_speed_kmh,
            wind_gusts_kmh=point.wind_gusts_kmh,
            rain_prob_pct=point.precipitation_probability_pct,
            precip_mm=point.precipitation_mm,
            settings=settings,
        )
        slots.append(
            SprayWindowSlot(
                timestamp=point.timestamp,
                status=status,
                temperature_c=point.temperature_c,
                wind_speed_kmh=point.wind_speed_kmh,
                wind_gusts_kmh=point.wind_gusts_kmh,
                precipitation_probability_pct=point.precipitation_probability_pct,
                precipitation_mm=point.precipitation_mm,
                reasons=reasons,
            )
        )

    thresholds = SprayThresholdsUsed(
        wind_preferred_max_kmh=settings.spray_wind_preferred_max_kmh,
        wind_caution_max_kmh=settings.spray_wind_caution_max_kmh,
        gust_caution_max_kmh=settings.spray_gust_caution_max_kmh,
        rain_prob_preferred_max_pct=settings.spray_rain_prob_preferred_max_pct,
        rain_prob_caution_max_pct=settings.spray_rain_prob_caution_max_pct,
        precip_max_mm=settings.spray_precip_max_mm,
        temp_min_c=settings.spray_temp_min_c,
        temp_caution_max_c=settings.spray_temp_caution_max_c,
        temp_unfavorable_max_c=settings.spray_temp_unfavorable_max_c,
    )

    return SprayWindowSummary(
        current_status=current_status,
        current_reasons=current_reasons,
        slots=slots,
        thresholds_used=thresholds,
    )
