"""Speech-to-Text service supporting Groq Whisper and OpenAI Whisper providers."""

import logging
from typing import Literal, Protocol

import httpx

from _app.core.config import Settings, get_settings
from _app.core.exceptions import AppError
from _app.core.security import SupportedLanguage
from _app.schemas.stt import STTResponse
from _app.services.audio_validator import ValidatedAudio

logger = logging.getLogger("kisansathi.stt")

GROQ_TRANSCRIPTION_URL = "https://api.groq.com/openai/v1/audio/transcriptions"
OPENAI_TRANSCRIPTION_URL = "https://api.openai.com/v1/audio/transcriptions"

# Whisper accepts ISO-639-1 codes; Rajasthani uses 'hi' (Devanagari) as closest hint.
WHISPER_LANGUAGE_HINTS: dict[SupportedLanguage, str] = {
    SupportedLanguage.EN: "en",
    SupportedLanguage.HI: "hi",
    SupportedLanguage.RAJ: "hi",
}


class SpeechToTextProvider(Protocol):
    """Protocol allowing clean mocking of STT providers in automated tests."""

    async def transcribe_audio(
        self,
        *,
        audio: ValidatedAudio,
        language: SupportedLanguage | None,
    ) -> STTResponse:
        """Transcribe validated audio bytes into text."""
        ...


class WhisperSTTService:
    """Calls Groq or OpenAI Whisper-compatible transcription API asynchronously."""

    def __init__(self, settings: Settings) -> None:
        self.settings = settings

    def _resolve_provider_config(
        self,
    ) -> tuple[Literal["groq", "openai"], str, str, str]:
        provider = self.settings.stt_provider.strip().lower()
        if provider == "groq":
            api_key = self.settings.groq_api_key.strip()
            model = self.settings.groq_stt_model.strip()
            if not api_key or not model:
                raise AppError(
                    code="STT_NOT_CONFIGURED",
                    message=(
                        "Groq speech-to-text is not configured on the server. "
                        "Set GROQ_API_KEY and GROQ_STT_MODEL in backend environment variables."
                    ),
                    status_code=503,
                )
            return "groq", GROQ_TRANSCRIPTION_URL, api_key, model

        if provider == "openai":
            api_key = self.settings.openai_api_key.strip()
            model = self.settings.openai_stt_model.strip()
            if not api_key or not model:
                raise AppError(
                    code="STT_NOT_CONFIGURED",
                    message=(
                        "OpenAI speech-to-text is not configured on the server. "
                        "Set OPENAI_API_KEY and OPENAI_STT_MODEL in backend environment variables."
                    ),
                    status_code=503,
                )
            return "openai", OPENAI_TRANSCRIPTION_URL, api_key, model

        raise AppError(
            code="STT_PROVIDER_INVALID",
            message="Configured STT_PROVIDER is invalid. Use 'groq' or 'openai'.",
            status_code=500,
        )

    async def transcribe_audio(
        self,
        *,
        audio: ValidatedAudio,
        language: SupportedLanguage | None,
    ) -> STTResponse:
        """Upload validated audio in-memory to Whisper provider without disk persistence."""
        provider_name, endpoint_url, api_key, model = self._resolve_provider_config()

        form_data: dict[str, str] = {
            "model": model,
            "response_format": "verbose_json",
        }
        if language is not None:
            form_data["language"] = WHISPER_LANGUAGE_HINTS[language]

        files = {
            "file": (f"recording.{audio.file_extension}", audio.data, audio.mime_type)
        }
        headers = {"Authorization": f"Bearer {api_key}"}

        try:
            async with httpx.AsyncClient(
                timeout=self.settings.stt_timeout_seconds
            ) as client:
                response = await client.post(
                    endpoint_url,
                    headers=headers,
                    data=form_data,
                    files=files,
                )
        except httpx.TimeoutException as exc:
            logger.warning("STT request timed out for provider=%s", provider_name)
            raise AppError(
                code="STT_TIMEOUT",
                message="Speech transcription timed out. Please try a shorter recording.",
                status_code=504,
            ) from exc
        except httpx.HTTPError as exc:
            logger.error("STT network failure provider=%s err=%s", provider_name, exc.__class__.__name__)
            raise AppError(
                code="STT_PROVIDER_UNAVAILABLE",
                message="Speech transcription service is currently unreachable.",
                status_code=502,
            ) from exc

        if response.status_code == 429:
            raise AppError(
                code="STT_RATE_LIMITED",
                message="Too many voice transcription requests. Please wait a moment and try again.",
                status_code=429,
            )
        if response.status_code in (401, 403):
            logger.error("STT provider rejected credentials provider=%s", provider_name)
            raise AppError(
                code="STT_PROVIDER_AUTH_ERROR",
                message="Speech transcription provider rejected server credentials.",
                status_code=502,
            )
        if response.status_code >= 400:
            logger.error(
                "STT provider returned error status=%s provider=%s",
                response.status_code,
                provider_name,
            )
            raise AppError(
                code="STT_PROVIDER_UNAVAILABLE",
                message="Speech transcription failed at provider. Please try again.",
                status_code=502,
            )

        try:
            payload = response.json()
        except ValueError as exc:
            raise AppError(
                code="STT_INVALID_RESPONSE",
                message="Speech transcription provider returned an invalid response.",
                status_code=502,
            ) from exc

        transcribed = str(payload.get("text", "")).strip()
        if not transcribed:
            raise AppError(
                code="EMPTY_TRANSCRIPTION",
                message="No speech was detected in the recording. Please speak clearly and try again.",
                status_code=422,
            )

        detected_lang = payload.get("language")
        if detected_lang is not None:
            detected_lang = str(detected_lang)

        return STTResponse(
            transcribed_text=transcribed,
            detected_language=detected_lang,
            provider=provider_name,
            status="completed",
        )


def get_stt_service(settings: Settings | None = None) -> WhisperSTTService:
    """FastAPI dependency returning configured WhisperSTTService."""
    return WhisperSTTService(settings or get_settings())
