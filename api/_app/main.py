"""FastAPI application factory for KisanSathi."""

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from _app.core.config import get_settings
from _app.core.exceptions import register_exception_handlers
from _app.database.session import dispose_engine
from _app.routers import (
    admin_marketplace_router,
    auth_router,
    diagnoses_router,
    health_router,
    marketplace_router,
    stt_router,
    treatments_router,
    users_router,
    weather_router,
)


@asynccontextmanager
async def lifespan(_app: FastAPI) -> AsyncIterator[None]:
    """Manage application startup and clean database engine disposal on shutdown."""
    yield
    dispose_engine()


def create_app() -> FastAPI:
    """Build and configure the FastAPI application instance."""
    settings = get_settings()

    application = FastAPI(
        title=f"{settings.app_name} API",
        version=settings.app_version,
        docs_url="/api/docs" if not settings.is_production else None,
        redoc_url=None,
        openapi_url="/api/openapi.json" if not settings.is_production else None,
        lifespan=lifespan,
    )

    application.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_credentials=False,
        allow_methods=["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
        allow_headers=["Content-Type", "Authorization"],
    )

    register_exception_handlers(application)
    application.include_router(health_router, prefix="/api")
    application.include_router(auth_router, prefix="/api/v1")
    application.include_router(users_router, prefix="/api/v1")
    application.include_router(diagnoses_router, prefix="/api/v1")
    application.include_router(treatments_router, prefix="/api/v1")
    application.include_router(marketplace_router, prefix="/api/v1")
    application.include_router(admin_marketplace_router, prefix="/api/v1")
    application.include_router(stt_router, prefix="/api/v1")
    application.include_router(weather_router, prefix="/api/v1")

    return application


app = create_app()
