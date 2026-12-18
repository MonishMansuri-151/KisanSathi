"""Pydantic schemas for database-driven treatment recommendations."""

from typing import Literal

from pydantic import BaseModel, Field

from _app.core.security import SupportedLanguage

TreatmentType = Literal[
    "organic",
    "biological",
    "cultural",
    "preventive",
    "chemical_guidance",
]
VerificationStatus = Literal["verified", "pending_review", "rejected"]
DataStatus = Literal["verified", "demo", "mixed", "none"]

CHEMICAL_SAFETY_NOTICE = (
    "Chemical product recommendations and label-based usage instructions will be "
    "available only after matching verified product-label information."
)


class TreatmentRecommendationItem(BaseModel):
    """Single source-attributed treatment guidance card returned from the DB."""

    id: str
    treatment_type: TreatmentType
    title: str
    description: str
    instructions: list[str] = Field(default_factory=list)
    precautions: list[str] = Field(default_factory=list)
    applicable_growth_stages: list[str] = Field(default_factory=list)
    source_name: str
    source_url: str | None = None
    source_type: str
    verification_status: VerificationStatus
    is_demo: bool
    language: SupportedLanguage
    is_provisional_translation: bool = False


class VerifiedChemicalLabelGuidance(BaseModel):
    """Phase 7 interface contract for verified product-label chemical guidance."""

    product_name: str
    approved_crop: str
    approved_condition: str
    label_dosage: str
    application_method: str
    ppe: str | None = None
    pre_harvest_interval: str | None = None
    re_entry_period: str | None = None
    precautions: list[str] = Field(default_factory=list)
    toxicity_band: str | None = None
    registration_number: str | None = None
    source_name: str
    verification_status: Literal["verified"] = "verified"


class GroupedRecommendations(BaseModel):
    """Recommendations grouped by intervention category."""

    organic: list[TreatmentRecommendationItem] = Field(default_factory=list)
    biological: list[TreatmentRecommendationItem] = Field(default_factory=list)
    cultural: list[TreatmentRecommendationItem] = Field(default_factory=list)
    preventive: list[TreatmentRecommendationItem] = Field(default_factory=list)
    chemical_guidance: list[VerifiedChemicalLabelGuidance] = Field(default_factory=list)


class TreatmentRecommendationResponse(BaseModel):
    """Structured response for GET /api/v1/treatments/recommendations/{diagnosis_id}."""

    diagnosis_id: str | None = None
    crop: str
    condition: str
    category: str
    requested_language: SupportedLanguage
    resolved_language: SupportedLanguage
    fallback_language_used: bool = False
    preliminary_only: bool = False
    expert_review_required: bool = False
    data_status: DataStatus
    safety_notice: str
    chemical_safety_notice: str = CHEMICAL_SAFETY_NOTICE
    empty_reason: str | None = None
    recommendations: GroupedRecommendations


class GuestTreatmentPreviewRequest(BaseModel):
    """Explicit stateless request for guest diagnosis treatment lookup (no DB write)."""

    crop_name: str = Field(min_length=1, max_length=100)
    category: str = Field(min_length=1, max_length=100)
    condition_name: str = Field(min_length=1, max_length=160)
    confidence: float = Field(ge=0.0, le=1.0)
    severity: str = Field(min_length=1, max_length=32)
    needs_expert_referral: bool = False
    growth_stage: str | None = Field(default=None, max_length=80)
    language: SupportedLanguage = SupportedLanguage.EN


class TreatmentConditionSummary(BaseModel):
    """Summary of available curated conditions in the treatment knowledge base."""

    condition_key: str
    condition_name: str
    category: str
    crops: list[str]
    available_record_count: int
