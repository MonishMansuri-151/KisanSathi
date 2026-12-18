"""Crop diagnosis orchestration, history retrieval, idempotent sync, and deletion service."""

from datetime import datetime, time, timezone

from fastapi import UploadFile
from pydantic import ValidationError
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from _app.core.config import Settings
from _app.core.exceptions import AppError
from _app.core.security import SupportedLanguage
from _app.models.diagnosis import Diagnosis
from _app.models.user import User
from _app.repositories.audit_log_repository import AuditLogRepository
from _app.repositories.diagnosis_repository import DiagnosisRepository
from _app.schemas.diagnosis import (
    DiagnosisCreateResponse,
    DiagnosisDeleteResponse,
    DiagnosisHistoryListResponse,
    GeminiDiagnosisPayload,
)
from _app.services.gemini_service import VisionDiagnosisProvider
from _app.services.image_validator import validate_uploaded_images


def _parse_iso_date_bound(raw: str | None, *, end_of_day: bool) -> datetime | None:
    if raw is None or not raw.strip():
        return None
    cleaned = raw.strip()
    try:
        parsed_date = datetime.strptime(cleaned, "%Y-%m-%d").date()
    except ValueError as exc:
        raise AppError(
            code="INVALID_DATE_FILTER",
            message="Date filters must use YYYY-MM-DD format.",
            status_code=400,
        ) from exc
    bound_time = time(23, 59, 59, 999999) if end_of_day else time(0, 0, 0, 0)
    return datetime.combine(parsed_date, bound_time, tzinfo=timezone.utc)


class DiagnosisService:
    """Coordinates image validation, Gemini Vision diagnosis, history, sync idempotency, and deletion."""

    def __init__(
        self,
        *,
        db: Session,
        settings: Settings,
        vision_provider: VisionDiagnosisProvider,
    ) -> None:
        self.db = db
        self.settings = settings
        self.vision_provider = vision_provider
        self.diagnoses = DiagnosisRepository(db)
        self.audit_logs = AuditLogRepository(db)

    @staticmethod
    def _serialize_record(record: Diagnosis) -> DiagnosisCreateResponse:
        raw_result = dict(record.result_json)
        request_context = raw_result.pop("request_context", {})
        if not isinstance(request_context, dict):
            request_context = {}

        try:
            validated_result = GeminiDiagnosisPayload.model_validate(raw_result)
        except ValidationError as exc:
            raise AppError(
                code="INVALID_DIAGNOSIS_RECORD",
                message="Stored diagnosis record could not be parsed safely.",
                status_code=500,
            ) from exc

        try:
            lang = SupportedLanguage(record.language)
        except ValueError:
            lang = SupportedLanguage.EN

        return DiagnosisCreateResponse(
            diagnosis_id=record.id,
            client_request_id=record.client_request_id,
            persisted=True,
            crop_name=record.crop,
            growth_stage=request_context.get("growth_stage"),
            language=lang,
            district=request_context.get("district"),
            symptoms_reported=request_context.get("symptoms_reported"),
            created_at=record.created_at,
            result=validated_result,
        )

    async def diagnose_crop(
        self,
        *,
        images: list[UploadFile],
        crop_name: str,
        growth_stage: str | None,
        language: SupportedLanguage,
        symptoms: str | None,
        district: str | None,
        current_user: User | None,
        client_request_id: str | None = None,
    ) -> DiagnosisCreateResponse:
        """Validate uploads, enforce idempotency if queued, invoke Gemini Vision, and persist."""
        cleaned_crop = crop_name.strip()
        if not cleaned_crop:
            raise AppError(
                code="CROP_NAME_REQUIRED",
                message="Please provide a crop name before requesting diagnosis.",
                status_code=422,
            )

        cleaned_client_id = (
            client_request_id.strip()
            if client_request_id and client_request_id.strip()
            else None
        )

        # Idempotent sync check before invoking Gemini Vision.
        if current_user is not None and cleaned_client_id is not None:
            existing = self.diagnoses.get_by_client_request_id(
                user_id=current_user.id,
                client_request_id=cleaned_client_id,
            )
            if existing is not None:
                return self._serialize_record(existing)

        cleaned_stage = growth_stage.strip() if growth_stage and growth_stage.strip() else None
        cleaned_symptoms = symptoms.strip() if symptoms and symptoms.strip() else None
        cleaned_district = district.strip() if district and district.strip() else None

        validated_images = await validate_uploaded_images(
            images,
            max_bytes_per_image=self.settings.max_diagnosis_image_bytes,
        )

        ai_result = await self.vision_provider.analyze_crop_images(
            images=validated_images,
            crop_name=cleaned_crop,
            growth_stage=cleaned_stage,
            language=language,
            symptoms=cleaned_symptoms,
            district=cleaned_district,
        )

        if current_user is None:
            return DiagnosisCreateResponse(
                diagnosis_id=None,
                client_request_id=cleaned_client_id,
                persisted=False,
                crop_name=cleaned_crop,
                growth_stage=cleaned_stage,
                language=language,
                district=cleaned_district,
                symptoms_reported=cleaned_symptoms,
                created_at=datetime.now(timezone.utc),
                result=ai_result,
            )

        result_payload = {
            **ai_result.model_dump(),
            "request_context": {
                "crop_name": cleaned_crop,
                "growth_stage": cleaned_stage,
                "district": cleaned_district,
                "symptoms_reported": cleaned_symptoms,
            },
        }

        try:
            saved = self.diagnoses.create(
                user_id=current_user.id,
                client_request_id=cleaned_client_id,
                crop=cleaned_crop,
                category=ai_result.category,
                condition_name=ai_result.condition_name,
                confidence=ai_result.confidence,
                severity=ai_result.severity,
                result_json=result_payload,
                language=language.value,
                needs_expert=ai_result.needs_expert_referral,
            )
        except IntegrityError:
            self.db.rollback()
            if cleaned_client_id is not None:
                existing = self.diagnoses.get_by_client_request_id(
                    user_id=current_user.id,
                    client_request_id=cleaned_client_id,
                )
                if existing is not None:
                    return self._serialize_record(existing)
            raise

        self.audit_logs.create(
            actor_user_id=current_user.id,
            action="diagnosis.created",
            resource_type="diagnosis",
            resource_id=saved.id,
            metadata_json={
                "crop": cleaned_crop,
                "category": ai_result.category,
                "language": language.value,
                "client_request_id": cleaned_client_id,
            },
        )

        return DiagnosisCreateResponse(
            diagnosis_id=saved.id,
            client_request_id=saved.client_request_id,
            persisted=True,
            crop_name=cleaned_crop,
            growth_stage=cleaned_stage,
            language=language,
            district=cleaned_district,
            symptoms_reported=cleaned_symptoms,
            created_at=saved.created_at,
            result=ai_result,
        )

    def get_user_diagnosis(
        self,
        *,
        diagnosis_id: str,
        current_user: User,
    ) -> DiagnosisCreateResponse:
        """Retrieve a saved diagnosis owned by the authenticated user."""
        record = self.diagnoses.get_by_id_for_user(
            diagnosis_id=diagnosis_id,
            user_id=current_user.id,
        )
        if record is None:
            raise AppError(
                code="DIAGNOSIS_NOT_FOUND",
                message="Diagnosis record was not found.",
                status_code=404,
            )
        return self._serialize_record(record)

    def list_user_diagnoses(
        self,
        *,
        current_user: User,
        crop: str | None = None,
        search: str | None = None,
        date_from: str | None = None,
        date_to: str | None = None,
        limit: int = 50,
        offset: int = 0,
    ) -> DiagnosisHistoryListResponse:
        """Return paginated authenticated diagnosis history sorted newest first."""
        parsed_from = _parse_iso_date_bound(date_from, end_of_day=False)
        parsed_to = _parse_iso_date_bound(date_to, end_of_day=True)

        records, total = self.diagnoses.list_for_user(
            user_id=current_user.id,
            crop=crop,
            search=search,
            date_from=parsed_from,
            date_to=parsed_to,
            limit=limit,
            offset=offset,
        )
        return DiagnosisHistoryListResponse(
            items=[self._serialize_record(rec) for rec in records],
            total=total,
            limit=limit,
            offset=offset,
        )

    def delete_user_diagnosis(
        self,
        *,
        diagnosis_id: str,
        current_user: User,
    ) -> DiagnosisDeleteResponse:
        """Delete an owned diagnosis record and record an audit log entry."""
        deleted = self.diagnoses.delete_for_user(
            diagnosis_id=diagnosis_id,
            user_id=current_user.id,
        )
        if deleted is None:
            raise AppError(
                code="DIAGNOSIS_NOT_FOUND",
                message="Diagnosis record was not found.",
                status_code=404,
            )

        self.audit_logs.create(
            actor_user_id=current_user.id,
            action="diagnosis.deleted",
            resource_type="diagnosis",
            resource_id=diagnosis_id,
            metadata_json={"crop": deleted.crop},
        )
        return DiagnosisDeleteResponse(deleted=True, diagnosis_id=diagnosis_id)
