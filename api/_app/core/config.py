"""Environment-driven settings for the KisanSathi backend."""

from functools import lru_cache
from pathlib import Path
from typing import List

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict

ROOT_ENV_FILE = Path(__file__).resolve().parents[3] / ".env"
DEFAULT_SQLITE_PATH = Path(__file__).resolve().parents[3] / "kisansathi.db"
DEFAULT_SQLITE_URL = f"sqlite:///{DEFAULT_SQLITE_PATH.as_posix()}"


class Settings(BaseSettings):
    """Application settings loaded from environment variables and optional root .env."""

    app_name: str = Field(default="KisanSathi", alias="APP_NAME")
    app_env: str = Field(default="development", alias="APP_ENV")
    app_version: str = Field(default="0.1.0", alias="APP_VERSION")
    api_host: str = Field(default="127.0.0.1", alias="API_HOST")
    api_port: int = Field(default=8000, alias="API_PORT")
    cors_origins_raw: str = Field(
        default="http://localhost:5173,http://127.0.0.1:5173",
        alias="CORS_ORIGINS",
    )

    database_url: str = Field(default=DEFAULT_SQLITE_URL, alias="DATABASE_URL")
    turso_auth_token: str = Field(default="", alias="TURSO_AUTH_TOKEN")

    firebase_project_id: str = Field(default="", alias="FIREBASE_PROJECT_ID")
    firebase_client_email: str = Field(default="", alias="FIREBASE_CLIENT_EMAIL")
    firebase_private_key: str = Field(default="", alias="FIREBASE_PRIVATE_KEY")
    google_application_credentials: str = Field(
        default="", alias="GOOGLE_APPLICATION_CREDENTIALS"
    )

    gemini_api_key: str = Field(default="", alias="GEMINI_API_KEY")
    gemini_model: str = Field(default="", alias="GEMINI_MODEL")
    gemini_timeout_seconds: float = Field(default=30.0, alias="GEMINI_TIMEOUT_SECONDS")
    max_diagnosis_image_bytes: int = Field(
        default=4 * 1024 * 1024, alias="MAX_DIAGNOSIS_IMAGE_BYTES"
    )

    stt_provider: str = Field(default="groq", alias="STT_PROVIDER")
    groq_api_key: str = Field(default="", alias="GROQ_API_KEY")
    groq_stt_model: str = Field(default="", alias="GROQ_STT_MODEL")
    openai_api_key: str = Field(default="", alias="OPENAI_API_KEY")
    openai_stt_model: str = Field(default="", alias="OPENAI_STT_MODEL")
    stt_timeout_seconds: float = Field(default=30.0, alias="STT_TIMEOUT_SECONDS")
    max_stt_audio_bytes: int = Field(
        default=10 * 1024 * 1024, alias="MAX_STT_AUDIO_BYTES"
    )
    max_stt_duration_seconds: float = Field(
        default=120.0, alias="MAX_STT_DURATION_SECONDS"
    )

    open_meteo_base_url: str = Field(
        default="https://api.open-meteo.com/v1/forecast",
        alias="OPEN_METEO_BASE_URL",
    )
    met_no_fallback_enabled: bool = Field(
        default=True, alias="WEATHER_MET_NO_FALLBACK_ENABLED"
    )
    met_no_base_url: str = Field(
        default="https://api.met.no/weatherapi/locationforecast/2.0/compact",
        alias="MET_NO_BASE_URL",
    )
    met_no_user_agent: str = Field(
        default="KisanSathi/0.1.0 (https://github.com/kisansathi)",
        alias="MET_NO_USER_AGENT",
    )
    weather_timeout_seconds: float = Field(
        default=12.0, alias="WEATHER_TIMEOUT_SECONDS"
    )
    weather_cache_ttl_seconds: int = Field(
        default=600, alias="WEATHER_CACHE_TTL_SECONDS"
    )

    spray_wind_preferred_max_kmh: float = Field(
        default=10.0, alias="SPRAY_WIND_PREFERRED_MAX_KMH"
    )
    spray_wind_caution_max_kmh: float = Field(
        default=15.0, alias="SPRAY_WIND_CAUTION_MAX_KMH"
    )
    spray_gust_caution_max_kmh: float = Field(
        default=20.0, alias="SPRAY_GUST_CAUTION_MAX_KMH"
    )
    spray_rain_prob_preferred_max_pct: int = Field(
        default=30, alias="SPRAY_RAIN_PROB_PREFERRED_MAX_PCT"
    )
    spray_rain_prob_caution_max_pct: int = Field(
        default=50, alias="SPRAY_RAIN_PROB_CAUTION_MAX_PCT"
    )
    spray_precip_max_mm: float = Field(
        default=0.5, alias="SPRAY_PRECIP_MAX_MM"
    )
    spray_temp_min_c: float = Field(
        default=10.0, alias="SPRAY_TEMP_MIN_C"
    )
    spray_temp_caution_max_c: float = Field(
        default=32.0, alias="SPRAY_TEMP_CAUTION_MAX_C"
    )
    spray_temp_unfavorable_max_c: float = Field(
        default=36.0, alias="SPRAY_TEMP_UNFAVORABLE_MAX_C"
    )

    disease_risk_mod_humidity_pct: int = Field(
        default=65, alias="DISEASE_RISK_MOD_HUMIDITY_PCT"
    )
    disease_risk_high_humidity_pct: int = Field(
        default=80, alias="DISEASE_RISK_HIGH_HUMIDITY_PCT"
    )
    disease_risk_min_temp_c: float = Field(
        default=15.0, alias="DISEASE_RISK_MIN_TEMP_C"
    )
    disease_risk_max_temp_c: float = Field(
        default=32.0, alias="DISEASE_RISK_MAX_TEMP_C"
    )

    ai_rate_limit_per_minute: int = Field(
        default=20, alias="AI_RATE_LIMIT_PER_MINUTE"
    )
    stt_rate_limit_per_minute: int = Field(
        default=30, alias="STT_RATE_LIMIT_PER_MINUTE"
    )

    model_config = SettingsConfigDict(
        env_file=str(ROOT_ENV_FILE),
        env_file_encoding="utf-8",
        extra="ignore",
        populate_by_name=True,
    )

    @property
    def cors_origins(self) -> List[str]:
        """Parse comma-separated CORS origins into a clean list."""
        return [
            origin.strip()
            for origin in self.cors_origins_raw.split(",")
            if origin.strip()
        ]

    @property
    def is_production(self) -> bool:
        """Return True when running in production environment."""
        return self.app_env.lower() == "production"

    @property
    def effective_database_url(self) -> str:
        """Normalize database URL for local SQLite or Turso/libSQL."""
        url = self.database_url.strip() or DEFAULT_SQLITE_URL
        if url.startswith("libsql://"):
            return f"sqlite+{url}"
        return url

    @property
    def is_sqlite(self) -> bool:
        """Return True when using local SQLite file or in-memory SQLite."""
        url = self.effective_database_url
        return url.startswith("sqlite:///") and "libsql://" not in url

    @property
    def is_turso(self) -> bool:
        """Return True when configured for Turso/libSQL."""
        return "libsql://" in self.effective_database_url

    @property
    def firebase_private_key_normalized(self) -> str:
        """Normalize escaped newlines in PEM private keys from env vars."""
        return self.firebase_private_key.replace("\\n", "\n").strip()

    @property
    def is_firebase_configured(self) -> bool:
        """Return True when Firebase Admin credentials are configured."""
        has_inline_creds = bool(
            self.firebase_project_id.strip()
            and self.firebase_client_email.strip()
            and self.firebase_private_key_normalized
        )
        has_cred_file = bool(
            self.google_application_credentials.strip()
            and Path(self.google_application_credentials.strip()).is_file()
        )
        return has_inline_creds or has_cred_file

    @property
    def is_gemini_configured(self) -> bool:
        """Return True when both Gemini API key and model name are configured."""
        return bool(self.gemini_api_key.strip() and self.gemini_model.strip())


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    """Return cached settings instance."""
    return Settings()
