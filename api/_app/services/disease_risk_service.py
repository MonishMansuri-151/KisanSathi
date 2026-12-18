"""Configurable environmental screening service for crop disease risk radar."""

from _app.core.config import Settings
from _app.schemas.weather import (
    CurrentWeatherData,
    DiseaseRiskAssessment,
    DiseaseRiskFactor,
    DiseaseRiskLevel,
    HourlyWeatherPoint,
)


def build_disease_risk_assessment(
    *,
    current: CurrentWeatherData,
    hourly: list[HourlyWeatherPoint],
    settings: Settings,
    crop_selected: str | None = None,
) -> DiseaseRiskAssessment:
    """Estimate general weather-related disease risk without claiming confirmed infection."""
    cleaned_crop = crop_selected.strip() if crop_selected and crop_selected.strip() else None
    window = hourly[:48]

    temps = [p.temperature_c for p in window if p.temperature_c is not None]
    humidities = [p.relative_humidity_pct for p in window if p.relative_humidity_pct is not None]
    precip_values = [p.precipitation_mm for p in window if p.precipitation_mm is not None]

    if not temps and current.temperature_c is not None:
        temps = [current.temperature_c]
    if not humidities and current.relative_humidity_pct is not None:
        humidities = [current.relative_humidity_pct]

    if not temps or not humidities:
        return DiseaseRiskAssessment(
            risk_level="insufficient_data",
            is_crop_specific=False,
            crop_selected=cleaned_crop,
            relevant_weather_factors=[],
            explanation=(
                "Insufficient temperature or humidity observations are available to estimate "
                "weather-related environmental risk."
            ),
            forecast_period="Next 48 hours",
            confidence_note=(
                "Forecast data incomplete; inspect crops physically and retry weather refresh later."
            ),
            recommended_monitoring_action=(
                "Conduct routine field scouting for visible spots, wilting, or insect activity."
            ),
        )

    avg_temp = sum(temps) / len(temps)
    avg_humidity = sum(humidities) / len(humidities)
    max_humidity = max(humidities)
    total_precip = sum(precip_values) if precip_values else (current.precipitation_mm or 0.0)

    high_humid_hours = sum(
        1 for h in humidities if h >= settings.disease_risk_high_humidity_pct
    )
    mod_humid_hours = sum(
        1 for h in humidities if h >= settings.disease_risk_mod_humidity_pct
    )
    mild_temp_hours = sum(
        1
        for t in temps
        if settings.disease_risk_min_temp_c <= t <= settings.disease_risk_max_temp_c
    )

    factors = [
        DiseaseRiskFactor(
            factor="Relative humidity",
            observed_value=f"Avg {avg_humidity:.0f}% (peak {max_humidity}%)",
            note=(
                f"{high_humid_hours} hour(s) at or above {settings.disease_risk_high_humidity_pct}% humidity."
            ),
        ),
        DiseaseRiskFactor(
            factor="Temperature range",
            observed_value=f"Avg {avg_temp:.1f}°C ({min(temps):.1f}–{max(temps):.1f}°C)",
            note=(
                f"{mild_temp_hours} hour(s) between {settings.disease_risk_min_temp_c:.0f}°C "
                f"and {settings.disease_risk_max_temp_c:.0f}°C."
            ),
        ),
        DiseaseRiskFactor(
            factor="Expected rainfall",
            observed_value=f"{total_precip:.1f} mm over forecast window",
            note="Leaf wetness duration tends to increase during rainy or overcast periods.",
        ),
    ]

    in_favorable_temp_window = (
        settings.disease_risk_min_temp_c <= avg_temp <= settings.disease_risk_max_temp_c
    )

    risk_level: DiseaseRiskLevel
    if (
        (high_humid_hours >= 6 or (avg_humidity >= settings.disease_risk_high_humidity_pct and total_precip >= 2.0))
        and in_favorable_temp_window
    ):
        risk_level = "high"
        explanation = (
            "Prolonged high humidity combined with mild temperatures and moisture can create "
            "favorable environmental conditions for foliar fungal or bacterial spread. "
            "This is a weather-based indicator only, not a diagnosis."
        )
        monitoring = (
            "Inspect lower and shaded leaves closely over the next 2–3 days. If spots or "
            "lesions appear, upload photos in AI Crop Doctor or consult a local Krishi Vigyan Kendra."
        )
    elif (
        mod_humid_hours >= 8
        or total_precip >= 1.0
        or (avg_humidity >= settings.disease_risk_mod_humidity_pct and in_favorable_temp_window)
    ):
        risk_level = "moderate"
        explanation = (
            "Periods of moderate-to-high humidity or light rainfall may increase leaf moisture. "
            "Environmental conditions are moderately conducive to general plant stress or foliar diseases."
        )
        monitoring = (
            "Check field drainage, avoid unnecessary late-evening overhead irrigation, and "
            "scout representative plants periodically."
        )
    else:
        risk_level = "low"
        explanation = (
            "Forecast humidity and rainfall remain relatively low, which is generally less "
            "conducive to moisture-driven foliar diseases. Dry-weather pests can still occur."
        )
        monitoring = (
            "Continue routine weekly field observation for mites, aphids, thrips, or nutrient signs."
        )

    crop_note = (
        f" Selected crop '{cleaned_crop}' noted, but validated pathogen-specific rules are not yet configured;"
        if cleaned_crop
        else ""
    )

    return DiseaseRiskAssessment(
        risk_level=risk_level,
        is_crop_specific=False,
        crop_selected=cleaned_crop,
        relevant_weather_factors=factors,
        explanation=explanation,
        forecast_period=f"Next {max(1, len(window))} hours" if window else "Current surface reading",
        confidence_note=(
            f"General environmental screening heuristic using forecast averages.{crop_note} "
            "Local microclimate, irrigation schedule, and crop variety strongly influence real disease risk."
        ),
        recommended_monitoring_action=monitoring,
    )
