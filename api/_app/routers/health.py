"""Health check endpoint."""

from datetime import datetime, timezone

from fastapi import APIRouter, Depends

from _app.core.config import Settings, get_settings
from _app.schemas.common import HealthResponse

router = APIRouter(tags=["health"])


@router.get("/health", response_model=HealthResponse)
def get_health(settings: Settings = Depends(get_settings)) -> HealthResponse:
    """Return current backend health status and non-sensitive runtime metadata."""
    return HealthResponse(
        status="ok",
        service="kisansathi-api",
        version=settings.app_version,
        environment=settings.app_env,
        timestamp=datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
    )
