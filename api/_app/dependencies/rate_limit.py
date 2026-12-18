"""Sliding-window rate limiting dependency for AI and voice endpoints."""

from collections import defaultdict, deque
from threading import Lock
import time

from fastapi import Depends, Request

from _app.core.config import Settings, get_settings
from _app.core.exceptions import AppError

_LOCK = Lock()
_BUCKETS: dict[str, deque[float]] = defaultdict(deque)


def clear_rate_limits() -> None:
    """Reset in-memory rate-limit counters (useful in automated tests)."""
    with _LOCK:
        _BUCKETS.clear()


def _extract_client_key(request: Request, scope: str) -> str:
    forwarded = request.headers.get("x-forwarded-for")
    if forwarded:
        ip = forwarded.split(",")[0].strip()
    elif request.client and request.client.host:
        ip = request.client.host
    else:
        ip = "unknown"
    return f"{scope}:{ip}"


def _check_rate_limit(key: str, limit: int, window_seconds: int = 60) -> None:
    if limit <= 0:
        return

    now = time.monotonic()
    cutoff = now - window_seconds
    with _LOCK:
        bucket = _BUCKETS[key]
        while bucket and bucket[0] <= cutoff:
            bucket.popleft()
        if len(bucket) >= limit:
            raise AppError(
                code="RATE_LIMITED",
                message="Too many requests in a short period. Please wait a minute and try again.",
                status_code=429,
            )
        bucket.append(now)


def enforce_ai_rate_limit(
    request: Request,
    settings: Settings = Depends(get_settings),
) -> None:
    """Enforce per-minute request limit on Gemini Vision diagnosis calls."""
    key = _extract_client_key(request, "ai_diagnosis")
    _check_rate_limit(key, settings.ai_rate_limit_per_minute)


def enforce_stt_rate_limit(
    request: Request,
    settings: Settings = Depends(get_settings),
) -> None:
    """Enforce per-minute request limit on Whisper speech-to-text calls."""
    key = _extract_client_key(request, "voice_stt")
    _check_rate_limit(key, settings.stt_rate_limit_per_minute)
