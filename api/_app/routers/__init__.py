"""Router exports."""

from _app.routers.admin_marketplace import router as admin_marketplace_router
from _app.routers.auth import router as auth_router
from _app.routers.diagnoses import router as diagnoses_router
from _app.routers.health import router as health_router
from _app.routers.marketplace import router as marketplace_router
from _app.routers.stt import router as stt_router
from _app.routers.treatments import router as treatments_router
from _app.routers.users import router as users_router
from _app.routers.weather import router as weather_router

__all__ = [
    "admin_marketplace_router",
    "auth_router",
    "diagnoses_router",
    "health_router",
    "marketplace_router",
    "stt_router",
    "treatments_router",
    "users_router",
    "weather_router",
]
