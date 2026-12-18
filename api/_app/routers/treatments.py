"""Treatment recommendation endpoints."""

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from _app.core.exceptions import AppError
from _app.core.security import SupportedLanguage
from _app.dependencies.auth import get_current_db_user
from _app.dependencies.database import get_db
from _app.models.user import User
from _app.repositories.diagnosis_repository import DiagnosisRepository
from _app.schemas.treatment import (
    GuestTreatmentPreviewRequest,
    TreatmentConditionSummary,
    TreatmentRecommendationResponse,
)
from _app.services.treatment_service import TreatmentService

router = APIRouter(prefix="/treatments", tags=["treatments"])


@router.get("/conditions", response_model=list[TreatmentConditionSummary])
def list_treatment_conditions(
    db: Session = Depends(get_db),
) -> list[TreatmentConditionSummary]:
    """List curated crop conditions available in the treatment knowledge base."""
    return TreatmentService(db).list_conditions()


@router.get(
    "/recommendations/{diagnosis_id}",
    response_model=TreatmentRecommendationResponse,
)
def get_recommendations_for_diagnosis(
    diagnosis_id: str,
    language: SupportedLanguage | None = Query(default=None),
    current_user: User = Depends(get_current_db_user),
    db: Session = Depends(get_db),
) -> TreatmentRecommendationResponse:
    """Fetch database-backed treatment recommendations for an authenticated user's diagnosis."""
    diagnosis = DiagnosisRepository(db).get_by_id_for_user(
        diagnosis_id=diagnosis_id,
        user_id=current_user.id,
    )
    if diagnosis is None:
        raise AppError(
            code="DIAGNOSIS_NOT_FOUND",
            message="Diagnosis record was not found.",
            status_code=404,
        )

    return TreatmentService(db).get_recommendations_for_saved_diagnosis(
        diagnosis=diagnosis,
        requested_language=language,
    )


@router.post(
    "/recommendations/preview",
    response_model=TreatmentRecommendationResponse,
)
def preview_recommendations_for_guest(
    payload: GuestTreatmentPreviewRequest,
    db: Session = Depends(get_db),
) -> TreatmentRecommendationResponse:
    """Stateless lookup for temporary guest diagnoses (does not persist diagnosis records)."""
    return TreatmentService(db).get_recommendations_for_guest_preview(payload)
