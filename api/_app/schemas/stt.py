"""Pydantic schemas for Speech-to-Text transcription."""

from typing import Literal

from pydantic import BaseModel, Field


class STTResponse(BaseModel):
    """Response payload returned by POST /api/v1/stt."""

    transcribed_text: str = Field(description="Recognized text returned by the STT provider.")
    detected_language: str | None = Field(
        default=None,
        description="Language detected or used by the transcription provider.",
    )
    provider: Literal["groq", "openai"] = Field(
        description="Configured backend speech-to-text provider."
    )
    status: Literal["completed"] = "completed"
