"""Deterministic, safety-constrained treatment matching service."""

import re

from sqlalchemy.orm import Session

from _app.core.security import SupportedLanguage
from _app.models.diagnosis import Diagnosis
from _app.models.treatment_knowledge import TreatmentRecord
from _app.repositories.treatment_repository import TreatmentRepository
from _app.schemas.treatment import (
    CHEMICAL_SAFETY_NOTICE,
    DataStatus,
    GroupedRecommendations,
    GuestTreatmentPreviewRequest,
    TreatmentConditionSummary,
    TreatmentRecommendationItem,
    TreatmentRecommendationResponse,
)

LOW_CONFIDENCE_THRESHOLD = 0.55

LANGUAGE_FALLBACK_ORDER: dict[SupportedLanguage, list[SupportedLanguage]] = {
    SupportedLanguage.EN: [SupportedLanguage.EN],
    SupportedLanguage.HI: [SupportedLanguage.HI, SupportedLanguage.EN],
    SupportedLanguage.RAJ: [
        SupportedLanguage.RAJ,
        SupportedLanguage.HI,
        SupportedLanguage.EN,
    ],
}


def normalize_label(value: str | None) -> str:
    """Normalize crop/condition labels deterministically without unsafe fuzzy guesses."""
    if not value:
        return ""
    cleaned = value.strip().lower()
    # Remove parenthetical hints such as "Wheat (Gehu)" -> "wheat"
    cleaned = re.sub(r"\([^)]*\)", " ", cleaned)
    cleaned = re.sub(r"[_-]+", " ", cleaned)
    cleaned = re.sub(r"[^a-z0-9\s]", " ", cleaned)
    return re.sub(r"\s+", " ", cleaned).strip()


def normalize_key(crop: str, condition: str) -> str:
    """Build canonical condition_key candidate from normalized crop and condition."""
    crop_part = normalize_label(crop).replace(" ", "_")
    cond_part = normalize_label(condition).replace(" ", "_")
    if crop_part and cond_part:
        return f"{crop_part}_{cond_part}"
    return cond_part or crop_part


class TreatmentService:
    """Matches diagnosed crop conditions deterministically against TreatmentKnowledge."""

    def __init__(self, db: Session) -> None:
        self.db = db
        self.treatments = TreatmentRepository(db)

    def list_conditions(self) -> list[TreatmentConditionSummary]:
        """Return available curated conditions and non-rejected record counts."""
        rows = self.treatments.list_conditions_with_counts()
        return [
            TreatmentConditionSummary(
                condition_key=knowledge.condition_key,
                condition_name=knowledge.condition_name or knowledge.condition_key,
                category=knowledge.category,
                crops=list(knowledge.crops),
                available_record_count=count,
            )
            for knowledge, count in rows
        ]

    def get_recommendations_for_saved_diagnosis(
        self,
        *,
        diagnosis: Diagnosis,
        requested_language: SupportedLanguage | None = None,
    ) -> TreatmentRecommendationResponse:
        """Compute recommendations from a persisted Diagnosis row."""
        result_json = diagnosis.result_json if isinstance(diagnosis.result_json, dict) else {}
        request_ctx = result_json.get("request_context", {})
        if not isinstance(request_ctx, dict):
            request_ctx = {}

        try:
            lang = requested_language or SupportedLanguage(diagnosis.language)
        except ValueError:
            lang = SupportedLanguage.EN

        return self._match_treatments(
            diagnosis_id=diagnosis.id,
            crop_name=diagnosis.crop,
            category=diagnosis.category,
            condition_name=diagnosis.condition_name,
            confidence=diagnosis.confidence,
            severity=diagnosis.severity,
            needs_expert_referral=diagnosis.needs_expert,
            growth_stage=request_ctx.get("growth_stage"),
            requested_language=lang,
        )

    def get_recommendations_for_guest_preview(
        self,
        payload: GuestTreatmentPreviewRequest,
    ) -> TreatmentRecommendationResponse:
        """Compute stateless recommendations for a guest diagnosis without DB writes."""
        return self._match_treatments(
            diagnosis_id=None,
            crop_name=payload.crop_name,
            category=payload.category,
            condition_name=payload.condition_name,
            confidence=payload.confidence,
            severity=payload.severity,
            needs_expert_referral=payload.needs_expert_referral,
            growth_stage=payload.growth_stage,
            requested_language=payload.language,
        )

    def _match_treatments(
        self,
        *,
        diagnosis_id: str | None,
        crop_name: str,
        category: str,
        condition_name: str,
        confidence: float,
        severity: str,
        needs_expert_referral: bool,
        growth_stage: str | None,
        requested_language: SupportedLanguage,
    ) -> TreatmentRecommendationResponse:
        is_unclear = normalize_label(category) == "unclear"
        is_healthy = normalize_label(category) == "healthy"
        is_low_confidence = confidence < LOW_CONFIDENCE_THRESHOLD
        is_high_severity = normalize_label(severity) == "high"
        expert_required = (
            is_unclear or is_low_confidence or is_high_severity or needs_expert_referral
        )
        preliminary_only = is_low_confidence or is_unclear

        if is_unclear:
            return TreatmentRecommendationResponse(
                diagnosis_id=diagnosis_id,
                crop=crop_name,
                condition=condition_name,
                category=category,
                requested_language=requested_language,
                resolved_language=requested_language,
                fallback_language_used=False,
                preliminary_only=True,
                expert_review_required=True,
                data_status="none",
                safety_notice=(
                    "Diagnosis is unclear. Condition-specific treatment recommendations "
                    "are withheld until an agricultural expert inspects the crop."
                ),
                chemical_safety_notice=CHEMICAL_SAFETY_NOTICE,
                empty_reason=(
                    "No condition-specific treatment recommendations can be shown when "
                    "the diagnosis category is unclear."
                ),
                recommendations=GroupedRecommendations(),
            )

        if is_healthy:
            return TreatmentRecommendationResponse(
                diagnosis_id=diagnosis_id,
                crop=crop_name,
                condition=condition_name,
                category=category,
                requested_language=requested_language,
                resolved_language=requested_language,
                fallback_language_used=False,
                preliminary_only=preliminary_only,
                expert_review_required=expert_required,
                data_status="none",
                safety_notice="Crop appears healthy. Continue routine field monitoring.",
                chemical_safety_notice=CHEMICAL_SAFETY_NOTICE,
                empty_reason="Plant appears healthy; no treatment intervention is required.",
                recommendations=GroupedRecommendations(),
            )

        norm_crop = normalize_label(crop_name)
        norm_cond = normalize_label(condition_name)
        candidate_key = normalize_key(crop_name, condition_name)
        norm_stage = normalize_label(growth_stage)

        candidates = self.treatments.list_non_rejected_records()
        matched: list[tuple[int, TreatmentRecord]] = []

        for record in candidates:
            # Skip chemical_guidance in Phase 6 until verified label data is linked in Phase 7.
            if record.treatment_type == "chemical_guidance":
                continue

            record_crops = {normalize_label(c) for c in record.affected_crops}
            if norm_crop not in record_crops:
                continue

            record_key_norm = normalize_label(record.condition_key)
            record_name_norm = normalize_label(record.condition_name)
            condition_matches = (
                record.condition_key.strip().lower() == candidate_key
                or record_name_norm == norm_cond
                or record_key_norm == norm_cond
            )
            if not condition_matches:
                continue

            record_stages = [
                normalize_label(s) for s in record.applicable_growth_stages if normalize_label(s)
            ]
            if norm_stage and record_stages and norm_stage not in record_stages:
                continue

            stage_priority = 0 if (norm_stage and norm_stage in record_stages) else 1
            matched.append((stage_priority, record))

        if not matched:
            return TreatmentRecommendationResponse(
                diagnosis_id=diagnosis_id,
                crop=crop_name,
                condition=condition_name,
                category=category,
                requested_language=requested_language,
                resolved_language=requested_language,
                fallback_language_used=False,
                preliminary_only=preliminary_only,
                expert_review_required=expert_required,
                data_status="none",
                safety_notice=self._build_safety_notice(
                    is_low_confidence=is_low_confidence,
                    is_high_severity=is_high_severity,
                    expert_required=expert_required,
                    data_status="none",
                ),
                chemical_safety_notice=CHEMICAL_SAFETY_NOTICE,
                empty_reason=(
                    f"No curated treatment records matched '{condition_name}' for '{crop_name}'. "
                    "Please consult your nearest Krishi Vigyan Kendra or agriculture officer."
                ),
                recommendations=GroupedRecommendations(),
            )

        # Deterministic language resolution using priority order
        resolved_lang = requested_language
        selected_records: list[tuple[int, TreatmentRecord]] = []
        fallback_order = LANGUAGE_FALLBACK_ORDER[requested_language]

        for lang_option in fallback_order:
            lang_matches = [
                (prio, rec) for prio, rec in matched if rec.language == lang_option.value
            ]
            if lang_matches:
                resolved_lang = lang_option
                selected_records = lang_matches
                break

        fallback_used = resolved_lang != requested_language

        # Prioritize stage-specific matches first, then verified before pending_review
        status_rank = {"verified": 0, "pending_review": 1}
        selected_records.sort(
            key=lambda item: (
                item[0],
                status_rank.get(item[1].verification_status, 2),
                item[1].title.lower(),
            )
        )

        grouped = GroupedRecommendations()
        records_only = [rec for _prio, rec in selected_records]

        for rec in records_only:
            item = TreatmentRecommendationItem(
                id=rec.id,
                treatment_type=rec.treatment_type,  # type: ignore[arg-type]
                title=rec.title,
                description=rec.description,
                instructions=list(rec.instructions),
                precautions=list(rec.precautions),
                applicable_growth_stages=list(rec.applicable_growth_stages),
                source_name=rec.source_name,
                source_url=rec.source_url,
                source_type=rec.source_type,
                verification_status=rec.verification_status,  # type: ignore[arg-type]
                is_demo=rec.is_demo,
                language=SupportedLanguage(rec.language),
                is_provisional_translation=(rec.language == SupportedLanguage.RAJ.value),
            )
            if rec.treatment_type == "organic":
                grouped.organic.append(item)
            elif rec.treatment_type == "biological":
                grouped.biological.append(item)
            elif rec.treatment_type == "cultural":
                grouped.cultural.append(item)
            elif rec.treatment_type == "preventive":
                grouped.preventive.append(item)

        data_status = self._compute_data_status(records_only)

        return TreatmentRecommendationResponse(
            diagnosis_id=diagnosis_id,
            crop=crop_name,
            condition=condition_name,
            category=category,
            requested_language=requested_language,
            resolved_language=resolved_lang,
            fallback_language_used=fallback_used,
            preliminary_only=preliminary_only,
            expert_review_required=expert_required,
            data_status=data_status,
            safety_notice=self._build_safety_notice(
                is_low_confidence=is_low_confidence,
                is_high_severity=is_high_severity,
                expert_required=expert_required,
                data_status=data_status,
            ),
            chemical_safety_notice=CHEMICAL_SAFETY_NOTICE,
            empty_reason=None,
            recommendations=grouped,
        )

    @staticmethod
    def _compute_data_status(records: list[TreatmentRecord]) -> DataStatus:
        if not records:
            return "none"
        all_verified = all(
            rec.verification_status == "verified" and not rec.is_demo for rec in records
        )
        if all_verified:
            return "verified"
        any_verified = any(
            rec.verification_status == "verified" and not rec.is_demo for rec in records
        )
        return "mixed" if any_verified else "demo"

    @staticmethod
    def _build_safety_notice(
        *,
        is_low_confidence: bool,
        is_high_severity: bool,
        expert_required: bool,
        data_status: DataStatus,
    ) -> str:
        notices: list[str] = []
        if is_low_confidence:
            notices.append(
                "AI confidence is below 55%. Treat this guidance as preliminary only."
            )
        if is_high_severity:
            notices.append(
                "High severity reported. Prompt inspection by an agricultural expert is recommended."
            )
        elif expert_required:
            notices.append(
                "Consult a local agricultural expert or Krishi Vigyan Kendra before taking major action."
            )
        if data_status in ("demo", "mixed"):
            notices.append(
                "Educational demo records marked pending_review are not yet verified by an agronomist."
            )
        if not notices:
            notices.append(
                "Follow verified agricultural guidance and consult an expert if symptoms spread."
            )
        return " ".join(notices)
