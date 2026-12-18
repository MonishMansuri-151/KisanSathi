"""Speech-to-text endpoint for farmer symptom voice input."""

from fastapi import APIRouter, Depends, File, Form, UploadFile

from _app.core.config import Settings, get_settings
from _app.core.security import SupportedLanguage
from _app.dependencies.auth import get_optional_db_user
from _app.dependencies.rate_limit import enforce_stt_rate_limit
from _app.models.user import User
from _app.schemas.stt import STTResponse
from _app.services.audio_validator import validate_uploaded_audio
from _app.services.stt_service import SpeechToTextProvider, get_stt_service

router = APIRouter(prefix="/stt", tags=["voice"])


def _stt_provider_dep(settings: Settings = Depends(get_settings)) -> SpeechToTextProvider:
    return get_stt_service(settings)


@router.post("", response_model=STTResponse)
async def transcribe_speech(
    audio: UploadFile = File(...),
    language: SupportedLanguage | None = Form(default=None),
    duration_seconds: float | None = Form(default=None),
    _current_user: User | None = Depends(get_optional_db_user),
    _rate_limit: None = Depends(enforce_stt_rate_limit),
    settings: Settings = Depends(get_settings),
    stt_provider: SpeechToTextProvider = Depends(_stt_provider_dep),
) -> STTResponse:
    """Validate uploaded audio and transcribe speech using configured Whisper provider."""
    validated_audio = await validate_uploaded_audio(
        audio,
        max_bytes=settings.max_stt_audio_bytes,
        duration_seconds=duration_seconds,
        max_duration_seconds=settings.max_stt_duration_seconds,
    )
    return await stt_provider.transcribe_audio(
        audio=validated_audio,
        language=language,
    )
