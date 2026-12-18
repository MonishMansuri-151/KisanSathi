"""Binary audio validation using magic-byte signatures."""

from dataclasses import dataclass

from fastapi import UploadFile

from _app.core.exceptions import AppError


@dataclass(frozen=True)
class ValidatedAudio:
    """In-memory validated audio buffer ready for STT provider upload."""

    data: bytes
    mime_type: str
    file_extension: str


def detect_audio_format(data: bytes) -> tuple[str, str] | None:
    """Inspect binary magic bytes to validate WebM, OGG, WAV, MP3, MP4/M4A, or FLAC."""
    if len(data) < 12:
        return None

    # WebM / EBML
    if data[:4] == b"\x1a\x45\xdf\xa3":
        return "audio/webm", "webm"

    # OGG / Opus
    if data[:4] == b"OggS":
        return "audio/ogg", "ogg"

    # WAV (RIFF....WAVE)
    if data[:4] == b"RIFF" and data[8:12] == b"WAVE":
        return "audio/wav", "wav"

    # FLAC
    if data[:4] == b"fLaC":
        return "audio/flac", "flac"

    # MP4 / M4A (ftyp box)
    if data[4:8] == b"ftyp":
        return "audio/mp4", "m4a"

    # MP3 (ID3 tag or MPEG frame sync)
    if data[:3] == b"ID3" or (data[0] == 0xFF and (data[1] & 0xE0) == 0xE0):
        return "audio/mpeg", "mp3"

    return None


async def validate_uploaded_audio(
    upload: UploadFile,
    *,
    max_bytes: int,
    duration_seconds: float | None,
    max_duration_seconds: float,
) -> ValidatedAudio:
    """Validate non-empty audio, duration limit, byte size limit, and magic bytes."""
    if duration_seconds is not None:
        if duration_seconds <= 0:
            raise AppError(
                code="EMPTY_AUDIO_RECORDING",
                message="Recorded audio duration must be greater than zero.",
                status_code=400,
            )
        if duration_seconds > max_duration_seconds:
            raise AppError(
                code="AUDIO_DURATION_EXCEEDED",
                message=f"Recording exceeds maximum allowed duration of {int(max_duration_seconds)} seconds.",
                status_code=400,
            )

    try:
        raw = await upload.read(max_bytes + 1)
    finally:
        await upload.close()

    if len(raw) == 0:
        raise AppError(
            code="EMPTY_AUDIO_RECORDING",
            message="Uploaded audio recording is empty.",
            status_code=400,
        )

    if len(raw) > max_bytes:
        max_mb = round(max_bytes / (1024 * 1024), 1)
        raise AppError(
            code="AUDIO_TOO_LARGE",
            message=f"Audio recording exceeds maximum size of {max_mb} MB.",
            status_code=413,
        )

    detected = detect_audio_format(raw)
    if detected is None:
        raise AppError(
            code="UNSUPPORTED_AUDIO_FORMAT",
            message="Unsupported or corrupted audio format. Record using WebM, OGG, WAV, MP3, or M4A.",
            status_code=400,
        )

    mime_type, ext = detected
    return ValidatedAudio(data=raw, mime_type=mime_type, file_extension=ext)
