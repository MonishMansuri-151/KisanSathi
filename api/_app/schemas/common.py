"""Shared health and error Pydantic schemas."""

from typing import Literal

from pydantic import BaseModel, Field


class HealthResponse(BaseModel):
    """Response schema for GET /api/health."""

    status: Literal["ok"] = Field(description="Overall service health indicator.")
    service: str = Field(description="Backend service identifier.")
    version: str = Field(description="Current backend API version.")
    environment: str = Field(description="Active runtime environment name.")
    timestamp: str = Field(description="UTC ISO-8601 timestamp when health was evaluated.")


class ErrorDetail(BaseModel):
    """Structured error payload returned on failed API requests."""

    code: str = Field(description="Machine-readable error code.")
    message: str = Field(description="Safe human-readable error message.")
    status: int = Field(description="HTTP status code.")


class ErrorResponse(BaseModel):
    """Top-level error envelope returned by FastAPI exception handlers."""

    error: ErrorDetail
