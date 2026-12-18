"""Pydantic schemas for AI Crop Doctor Gemini output and diagnosis API."""

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field, model_validator

from _app.core.security import SupportedLanguage

DiagnosisCategory = Literal[
    "disease",
    "pest",
    "nutrient_deficiency",
    "healthy",
    "unclear",
]
SeverityLevel = Literal["low", "medium", "high", "unknown"]
SpreadRiskLevel = Literal["low", "medium", "high", "unknown"]

DEFAULT_DISCLAIMER = (
    "AI-generated preliminary assessment. Consult an agricultural expert for confirmation."
)


class DiagnosisAlternative(BaseModel):
    """Alternative possible condition identified from visible image clues."""

    condition_name: str = Field(min_length=1, max_length=160)
    reason: str = Field(min_length=1, max_length=300)


class GeminiDiagnosisPayload(BaseModel):
    """Validated structured diagnosis returned by Gemini Vision."""

    category: DiagnosisCategory
    condition_name: str = Field(min_length=1, max_length=160)
    scientific_name: str | None = Field(default=None, max_length=160)
    affected_crop: str = Field(min_length=1, max_length=100)
    confidence: float = Field(ge=0.0, le=1.0)
    top_alternatives: list[DiagnosisAlternative] = Field(default_factory=list)
    visible_symptoms: list[str] = Field(default_factory=list)
    likely_causes: list[str] = Field(default_factory=list)
    severity: SeverityLevel
    spread_risk: SpreadRiskLevel
    organic_treatments: list[str] = Field(default_factory=list)
    cultural_practices: list[str] = Field(default_factory=list)
    preventive_measures: list[str] = Field(default_factory=list)
    chemical_active_ingredients: list[str] = Field(default_factory=list)
    needs_expert_referral: bool
    referral_reason: str | None = Field(default=None, max_length=400)
    disclaimer: str = Field(default=DEFAULT_DISCLAIMER, min_length=10, max_length=500)

    @model_validator(mode="after")
    def enforce_safety_and_referral_rules(self) -> "GeminiDiagnosisPayload":
        """Ensure conservative expert referral flags on unclear, low-confidence, or severe cases."""
        if not self.disclaimer.strip():
            self.disclaimer = DEFAULT_DISCLAIMER

        if self.category == "unclear":
            self.needs_expert_referral = True
            if not self.referral_reason:
                self.referral_reason = (
                    "Image evidence is unclear. Consult a local agriculture officer or capture clearer photos."
                )
        elif self.confidence < 0.6 or self.severity == "high":
            self.needs_expert_referral = True
            if not self.referral_reason:
                self.referral_reason = (
                    "Low confidence or severe symptoms require in-person verification by an agronomist."
                )

        return self


class DiagnosisCreateResponse(BaseModel):
    """Response returned by POST /api/v1/diagnoses."""

    diagnosis_id: str | None = Field(
        default=None,
        description="Persisted database UUID for authenticated users; null for guest requests.",
    )
    client_request_id: str | None = Field(
        default=None,
        description="Optional client-supplied idempotency key for offline queue sync.",
    )
    persisted: bool = Field(
        description="True when saved to cloud database; false for guest mode.",
    )
    crop_name: str
    growth_stage: str | None = None
    language: SupportedLanguage
    district: str | None = None
    symptoms_reported: str | None = None
    created_at: datetime
    result: GeminiDiagnosisPayload


class DiagnosisHistoryListResponse(BaseModel):
    """Paginated authenticated diagnosis history response."""

    items: list[DiagnosisCreateResponse]
    total: int
    limit: int
    offset: int


class DiagnosisDeleteResponse(BaseModel):
    """Confirmation returned after deleting an owned diagnosis record."""

    deleted: bool = True
    diagnosis_id: str
