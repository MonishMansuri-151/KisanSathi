"""Tests for Phase 8 Speech-to-Text endpoint, audio validation, provider config, and language handling."""

import asyncio
from typing import Any

from fastapi.testclient import TestClient
import httpx
import pytest

from api.index import app
from _app.core.config import Settings, get_settings
from _app.core.security import SupportedLanguage
from _app.routers.stt import _stt_provider_dep
from _app.schemas.stt import STTResponse
from _app.services.audio_validator import ValidatedAudio, detect_audio_format
from _app.services.gemini_service import build_diagnosis_system_prompt
from _app.services.stt_service import WhisperSTTService

client = TestClient(app, raise_server_exceptions=False)

VALID_WEBM_BYTES = b"\x1a\x45\xdf\xa3" + b"\x00" * 32
VALID_OGG_BYTES = b"OggS" + b"\x00" * 32
VALID_WAV_BYTES = b"RIFF\x24\x00\x00\x00WAVEfmt " + b"\x00" * 20
VALID_MP3_BYTES = b"ID3" + b"\x03\x00" + b"\x00" * 32
VALID_M4A_BYTES = b"\x00\x00\x00\x18ftypM4A " + b"\x00" * 32
VALID_FLAC_BYTES = b"fLaC" + b"\x00" * 32


class FakeSTTProvider:
    def __init__(self, text: str = "पत्तों पर भूरे धब्बे हैं", provider: str = "groq") -> None:
        self.text = text
        self.provider = provider
        self.calls: list[dict[str, Any]] = []

    async def transcribe_audio(
        self,
        *,
        audio: ValidatedAudio,
        language: SupportedLanguage | None,
    ) -> STTResponse:
        self.calls.append(
            {
                "byte_len": len(audio.data),
                "mime_type": audio.mime_type,
                "language": language,
            }
        )
        return STTResponse(
            transcribed_text=self.text,
            detected_language=language.value if language else "hi",
            provider=self.provider,
            status="completed",
        )


@pytest.fixture(autouse=True)
def reset_overrides():
    app.dependency_overrides.clear()
    yield
    app.dependency_overrides.clear()


def test_detect_audio_format_magic_bytes() -> None:
    assert detect_audio_format(VALID_WEBM_BYTES) == ("audio/webm", "webm")
    assert detect_audio_format(VALID_OGG_BYTES) == ("audio/ogg", "ogg")
    assert detect_audio_format(VALID_WAV_BYTES) == ("audio/wav", "wav")
    assert detect_audio_format(VALID_MP3_BYTES) == ("audio/mpeg", "mp3")
    assert detect_audio_format(VALID_M4A_BYTES) == ("audio/mp4", "m4a")
    assert detect_audio_format(VALID_FLAC_BYTES) == ("audio/flac", "flac")
    assert detect_audio_format(b"not-an-audio-file") is None
    assert detect_audio_format(b"short") is None


def test_stt_rejects_empty_and_invalid_audio() -> None:
    fake = FakeSTTProvider()
    app.dependency_overrides[_stt_provider_dep] = lambda: fake

    empty_resp = client.post(
        "/api/v1/stt",
        files={"audio": ("empty.webm", b"", "audio/webm")},
    )
    assert empty_resp.status_code == 400
    assert empty_resp.json()["error"]["code"] == "EMPTY_AUDIO_RECORDING"

    bad_magic_resp = client.post(
        "/api/v1/stt",
        files={"audio": ("spoofed.webm", b"plain text masquerading", "audio/webm")},
    )
    assert bad_magic_resp.status_code == 400
    assert bad_magic_resp.json()["error"]["code"] == "UNSUPPORTED_AUDIO_FORMAT"

    bad_duration_resp = client.post(
        "/api/v1/stt",
        data={"duration_seconds": "0"},
        files={"audio": ("clip.webm", VALID_WEBM_BYTES, "audio/webm")},
    )
    assert bad_duration_resp.status_code == 400
    assert bad_duration_resp.json()["error"]["code"] == "EMPTY_AUDIO_RECORDING"

    long_duration_resp = client.post(
        "/api/v1/stt",
        data={"duration_seconds": "999"},
        files={"audio": ("clip.webm", VALID_WEBM_BYTES, "audio/webm")},
    )
    assert long_duration_resp.status_code == 400
    assert long_duration_resp.json()["error"]["code"] == "AUDIO_DURATION_EXCEEDED"


def test_stt_rejects_oversized_audio() -> None:
    app.dependency_overrides[get_settings] = lambda: Settings(
        max_stt_audio_bytes=30,
        _env_file=None,  # type: ignore[call-arg]
    )
    app.dependency_overrides[_stt_provider_dep] = lambda: FakeSTTProvider()

    resp = client.post(
        "/api/v1/stt",
        files={"audio": ("clip.webm", VALID_WEBM_BYTES, "audio/webm")},
    )
    assert resp.status_code == 413
    assert resp.json()["error"]["code"] == "AUDIO_TOO_LARGE"


def test_stt_missing_api_keys_for_groq_and_openai() -> None:
    groq_settings = Settings(
        stt_provider="groq",
        groq_api_key="",
        _env_file=None,  # type: ignore[call-arg]
    )
    app.dependency_overrides[get_settings] = lambda: groq_settings

    resp_groq = client.post(
        "/api/v1/stt",
        files={"audio": ("clip.webm", VALID_WEBM_BYTES, "audio/webm")},
    )
    assert resp_groq.status_code == 503
    assert resp_groq.json()["error"]["code"] == "STT_NOT_CONFIGURED"

    openai_settings = Settings(
        stt_provider="openai",
        openai_api_key="",
        _env_file=None,  # type: ignore[call-arg]
    )
    app.dependency_overrides[get_settings] = lambda: openai_settings

    resp_openai = client.post(
        "/api/v1/stt",
        files={"audio": ("clip.webm", VALID_WEBM_BYTES, "audio/webm")},
    )
    assert resp_openai.status_code == 503
    assert resp_openai.json()["error"]["code"] == "STT_NOT_CONFIGURED"

    invalid_settings = Settings(
        stt_provider="unknown_vendor",
        _env_file=None,  # type: ignore[call-arg]
    )
    app.dependency_overrides[get_settings] = lambda: invalid_settings

    resp_invalid = client.post(
        "/api/v1/stt",
        files={"audio": ("clip.webm", VALID_WEBM_BYTES, "audio/webm")},
    )
    assert resp_invalid.status_code == 500
    assert resp_invalid.json()["error"]["code"] == "STT_PROVIDER_INVALID"


def test_stt_rejects_malformed_bearer_but_allows_guest() -> None:
    fake = FakeSTTProvider(text="Tomato leaves have yellow spots", provider="groq")
    app.dependency_overrides[_stt_provider_dep] = lambda: fake

    guest_resp = client.post(
        "/api/v1/stt",
        data={"language": "en", "duration_seconds": "4.5"},
        files={"audio": ("clip.webm", VALID_WEBM_BYTES, "audio/webm")},
    )
    assert guest_resp.status_code == 200
    assert guest_resp.json() == {
        "transcribed_text": "Tomato leaves have yellow spots",
        "detected_language": "en",
        "provider": "groq",
        "status": "completed",
    }
    assert len(fake.calls) == 1
    assert fake.calls[0]["language"] == SupportedLanguage.EN

    bad_scheme_resp = client.post(
        "/api/v1/stt",
        headers={"Authorization": "Basic dXNlcjpwYXNz"},
        files={"audio": ("clip.webm", VALID_WEBM_BYTES, "audio/webm")},
    )
    assert bad_scheme_resp.status_code == 401

    empty_bearer_resp = client.post(
        "/api/v1/stt",
        headers={"Authorization": "Bearer "},
        files={"audio": ("clip.webm", VALID_WEBM_BYTES, "audio/webm")},
    )
    assert empty_bearer_resp.status_code == 401


def test_whisper_service_raj_language_hint_and_provider_errors(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    captured: dict[str, Any] = {}

    class DummyAsyncClient:
        def __init__(self, *, mode: str = "ok") -> None:
            self.mode = mode

        async def __aenter__(self) -> "DummyAsyncClient":
            return self

        async def __aexit__(self, *_args: Any) -> None:
            return None

        async def post(self, url: str, headers: dict[str, str], data: dict[str, str], files: Any) -> httpx.Response:
            captured["url"] = url
            captured["data"] = data
            captured["has_bearer"] = headers["Authorization"].startswith("Bearer ")
            req = httpx.Request("POST", url)
            if self.mode == "timeout":
                raise httpx.ReadTimeout("timed out", request=req)
            if self.mode == "rate_limit":
                return httpx.Response(429, request=req, json={"error": "rate limit"})
            if self.mode == "empty":
                return httpx.Response(200, request=req, json={"text": "   ", "language": "hi"})
            return httpx.Response(200, request=req, json={"text": "पांदड़ा पीळा पड़ग्या", "language": "hi"})

    audio = ValidatedAudio(data=VALID_WEBM_BYTES, mime_type="audio/webm", file_extension="webm")

    openai_settings = Settings(
        stt_provider="openai",
        openai_api_key="test-key",
        openai_stt_model="whisper-1",
        _env_file=None,  # type: ignore[call-arg]
    )
    service = WhisperSTTService(openai_settings)

    monkeypatch.setattr("httpx.AsyncClient", lambda **_kwargs: DummyAsyncClient(mode="ok"))
    result = asyncio.run(service.transcribe_audio(audio=audio, language=SupportedLanguage.RAJ))
    assert captured["url"].startswith("https://api.openai.com/")
    assert captured["data"]["language"] == "hi"
    assert captured["data"]["model"] == "whisper-1"
    assert result.provider == "openai"
    assert result.transcribed_text == "पांदड़ा पीळा पड़ग्या"

    monkeypatch.setattr("httpx.AsyncClient", lambda **_kwargs: DummyAsyncClient(mode="timeout"))
    app.dependency_overrides[_stt_provider_dep] = lambda: service
    timeout_resp = client.post(
        "/api/v1/stt",
        files={"audio": ("clip.webm", VALID_WEBM_BYTES, "audio/webm")},
    )
    assert timeout_resp.status_code == 504
    assert timeout_resp.json()["error"]["code"] == "STT_TIMEOUT"

    monkeypatch.setattr("httpx.AsyncClient", lambda **_kwargs: DummyAsyncClient(mode="rate_limit"))
    rl_resp = client.post(
        "/api/v1/stt",
        files={"audio": ("clip.webm", VALID_WEBM_BYTES, "audio/webm")},
    )
    assert rl_resp.status_code == 429
    assert rl_resp.json()["error"]["code"] == "STT_RATE_LIMITED"

    monkeypatch.setattr("httpx.AsyncClient", lambda **_kwargs: DummyAsyncClient(mode="empty"))
    empty_resp = client.post(
        "/api/v1/stt",
        files={"audio": ("clip.webm", VALID_WEBM_BYTES, "audio/webm")},
    )
    assert empty_resp.status_code == 422
    assert empty_resp.json()["error"]["code"] == "EMPTY_TRANSCRIPTION"


def test_gemini_prompt_preserves_scientific_names_in_raj() -> None:
    prompt = build_diagnosis_system_prompt(SupportedLanguage.RAJ)
    assert "Devanagari" in prompt
    assert "scientific_name" in prompt
    assert "chemical_active_ingredients" in prompt
