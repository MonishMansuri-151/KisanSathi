"""Crop diagnosis API endpoints (creation, history, detail, and deletion)."""

from fastapi import APIRouter, Depends, File, Form, Query, UploadFile
from sqlalchemy.orm import Session

from _app.core.config import Settings, get_settings
from _app.core.security import SupportedLanguage
from _app.dependencies.auth import get_current_db_user, get_optional_db_user
from _app.dependencies.database import get_db
from _app.dependencies.rate_limit import enforce_ai_rate_limit
from _app.models.user import User
from _app.schemas.diagnosis import (
    DiagnosisCreateResponse,
    DiagnosisDeleteResponse,
    DiagnosisHistoryListResponse,
)
from _app.services.diagnosis_service import DiagnosisService
from _app.services.gemini_service import VisionDiagnosisProvider, get_gemini_service

router = APIRouter(prefix="/diagnoses", tags=["diagnoses"])


def _gemini_provider_dep(settings: Settings = Depends(get_settings)) -> VisionDiagnosisProvider:
    return get_gemini_service(settings)


@router.post("", response_model=DiagnosisCreateResponse)
async def create_diagnosis(
    images: list[UploadFile] = File(...),
    crop_name: str = Form(..., max_length=100),
    growth_stage: str | None = Form(default=None, max_length=80),
    language: SupportedLanguage = Form(default=SupportedLanguage.EN),
    symptoms: str | None = Form(default=None, max_length=1000),
    district: str | None = Form(default=None, max_length=100),
    client_request_id: str | None = Form(default=None, max_length=64),
    current_user: User | None = Depends(get_optional_db_user),
    _rate_limit: None = Depends(enforce_ai_rate_limit),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
    vision_provider: VisionDiagnosisProvider = Depends(_gemini_provider_dep),
) -> DiagnosisCreateResponse:
    """Analyze up to 3 crop images with Gemini Vision and optionally persist for signed-in users."""
    service = DiagnosisService(
        db=db,
        settings=settings,
        vision_provider=vision_provider,
    )
    return await service.diagnose_crop(
        images=images,
        crop_name=crop_name,
        growth_stage=growth_stage,
        language=language,
        symptoms=symptoms,
        district=district,
        current_user=current_user,
        client_request_id=client_request_id,
    )


@router.get("", response_model=DiagnosisHistoryListResponse)
def list_diagnosis_history(
    crop: str | None = Query(default=None, max_length=100),
    search: str | None = Query(default=None, max_length=120),
    date_from: str | None = Query(default=None, description="Inclusive YYYY-MM-DD lower bound."),
    date_to: str | None = Query(default=None, description="Inclusive YYYY-MM-DD upper bound."),
    limit: int = Query(default=50, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    current_user: User = Depends(get_current_db_user),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
    vision_provider: VisionDiagnosisProvider = Depends(_gemini_provider_dep),
) -> DiagnosisHistoryListResponse:
    """Return authenticated user's persisted diagnosis history sorted newest first."""
    service = DiagnosisService(
        db=db,
        settings=settings,
        vision_provider=vision_provider,
    )
    return service.list_user_diagnoses(
        current_user=current_user,
        crop=crop,
        search=search,
        date_from=date_from,
        date_to=date_to,
        limit=limit,
        offset=offset,
    )


@router.get("/{diagnosis_id}", response_model=DiagnosisCreateResponse)
def get_diagnosis_detail(
    diagnosis_id: str,
    current_user: User = Depends(get_current_db_user),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
    vision_provider: VisionDiagnosisProvider = Depends(_gemini_provider_dep),
) -> DiagnosisCreateResponse:
    """Return a persisted diagnosis owned by the authenticated caller."""
    service = DiagnosisService(
        db=db,
        settings=settings,
        vision_provider=vision_provider,
    )
    return service.get_user_diagnosis(
        diagnosis_id=diagnosis_id,
        current_user=current_user,
    )


@router.delete("/{diagnosis_id}", response_model=DiagnosisDeleteResponse)
def delete_diagnosis(
    diagnosis_id: str,
    current_user: User = Depends(get_current_db_user),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
    vision_provider: VisionDiagnosisProvider = Depends(_gemini_provider_dep),
) -> DiagnosisDeleteResponse:
    """Delete an owned diagnosis record from the backend database."""
    service = DiagnosisService(
        db=db,
        settings=settings,
        vision_provider=vision_provider,
    )
    return service.delete_user_diagnosis(
        diagnosis_id=diagnosis_id,
        current_user=current_user,
    )
