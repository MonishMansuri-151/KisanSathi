# KisanSathi – Phase 9: Weather Intelligence, Spray Window & Disease Risk Radar

## 1. Weather Provider Architecture (Open-Meteo)

Weather data is fetched exclusively through the FastAPI backend (`api/_app/services/weather_service.py`) from the public [Open-Meteo Forecast API](https://open-meteo.com/):

- **Base URL:** `OPEN_METEO_BASE_URL` (default `https://api.open-meteo.com/v1/forecast`, no API key required).
- **Request timeout:** Configurable via `WEATHER_TIMEOUT_SECONDS` (default `12.0`).
- **Requested variables & units:**
  - `timezone=auto` (respects local district timezone such as `Asia/Kolkata`)
  - `forecast_days` (`1..7`, default `7`)
  - `current`: `temperature_2m` (`°C`), `relative_humidity_2m` (`%`), `precipitation` (`mm`), `weather_code` (WMO code), `wind_speed_10m` (`km/h`), `wind_gusts_10m` (`km/h`)
  - `hourly`: `temperature_2m`, `relative_humidity_2m`, `precipitation_probability` (`%`), `precipitation`, `weather_code`, `wind_speed_10m`, `wind_gusts_10m`
  - `daily`: `weather_code`, `temperature_2m_max`, `temperature_2m_min`, `precipitation_sum`, `precipitation_probability_max`, `wind_speed_10m_max`, `wind_gusts_10m_max`

### Caching & Phase 10 Offline Preparation
- Responses are cached in memory for `WEATHER_CACHE_TTL_SECONDS` (default `600` seconds = 10 minutes), keyed by `(round(latitude, 2), round(longitude, 2), forecast_hours, forecast_days)`.
- Expired entries are evicted automatically; `?refresh=true` bypasses the cache.
- Every response includes `fetched_at`, `expires_at`, `cache_hit`, `timezone`, and `units` so Phase 10 Dexie.js offline caching can store and expire weather snapshots cleanly without trusting stale forecasts as live.

---

## 2. District Coordinates Configuration

District coordinates live strictly on the backend in `api/_app/data/districts.py` (`DISTRICTS` tuple) and are served dynamically via `GET /api/v1/weather/districts`.

- **Initial launch state (`RJ` — Rajasthan):** 20 districts (`jaipur`, `jodhpur`, `sikar`, `bikaner`, `alwar`, `ajmer`, `kota`, `udaipur`, `sri_ganganagar`, `hanumangarh`, `barmer`, `jaisalmer`, `nagaur`, `pali`, `bharatpur`, `bhilwara`, `chittorgarh`, `jhunjhunu`, `churu`, `tonk`).
- **Adding new districts or states:** Append a `DistrictEntry(code, name, state_code, state_name, latitude, longitude)` entry in `api/_app/data/districts.py`; both `/api/v1/weather/districts` and `/api/v1/weather/{current,forecast}` pick it up automatically.

### Location Privacy
- Browser GPS (`navigator.geolocation.getCurrentPosition`) is requested **only** when the user explicitly clicks **Use Current Location**.
- Coordinates are sent only in the live query to fetch Open-Meteo data and are not persisted in SQLite/Turso or `localStorage`.
- If location access is denied or unsupported, the UI cleanly falls back to district selection.

---

## 3. Spray Window Screening Heuristic (`spray_window_service.py`)

Evaluates current surface conditions and up to 48 hourly forecast points using configurable screening thresholds from `Settings` (`api/_app/core/config.py`):

| Parameter | Preferred (`favorable_weather`) | Caution (`caution`) | Unfavorable (`unfavorable_weather`) |
| --- | --- | --- | --- |
| Wind speed (`10m`) | `<= 10.0 km/h` | `10.1 – 15.0 km/h` | `> 15.0 km/h` |
| Wind gusts | `<= 15.0 km/h` | `15.1 – 20.0 km/h` | `> 20.0 km/h` |
| Rain probability | `<= 30%` | `31% – 50%` | `> 50%` |
| Expected rainfall | `<= 0.5 mm` | — | `> 0.5 mm` |
| Temperature | `10.0 – 31.9 °C` | `< 10.0 °C` or `32.0 – 35.9 °C` | `>= 36.0 °C` |

- **Missing-data rule:** If wind speed, temperature, or rain forecast fields are `None`, status becomes `insufficient_data` and no favorable spray window is claimed.
- **Label override rule:** Screening thresholds are general meteorological guides only. The product label's wind, temperature, rainfast period, and PPE instructions always override app heuristics.

---

## 4. Environmental Disease Risk Radar (`disease_risk_service.py`)

Evaluates the next 48 hours of temperature, relative humidity, and precipitation:

- **High (`high`):** `>= 6` hours at `>= 80%` relative humidity (or average `>= 80%` with `>= 2.0 mm` precipitation) combined with average temperature in `15°C – 32°C`.
- **Moderate (`moderate`):** `>= 8` hours at `>= 65%` humidity, `>= 1.0 mm` precipitation, or moderate-humidity/mild-temperature overlap.
- **Low (`low`):** Dry/low-humidity window with minimal precipitation.
- **Insufficient Data (`insufficient_data`):** Temperature or humidity observations missing.

### Limitations & Honesty Safeguards
- **Not a disease diagnosis:** Weather alone cannot confirm crop infection (`is_crop_specific` remains `false` unless validated crop-pathogen rules are added in future work).
- **No automatic prescriptions:** Recommends field scouting, drainage checks, or using AI Crop Doctor if visible symptoms appear—never prescribes chemicals.
