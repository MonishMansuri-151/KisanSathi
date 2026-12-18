"""Google Gemini Vision service and agricultural diagnosis prompt."""

import asyncio
import json
import logging
from typing import Protocol

from google import genai
from google.genai import errors as genai_errors
from google.genai import types
from pydantic import ValidationError

from _app.core.config import Settings, get_settings
from _app.core.exceptions import AppError
from _app.core.security import SupportedLanguage
from _app.schemas.diagnosis import GeminiDiagnosisPayload
from _app.services.image_validator import ValidatedImage

logger = logging.getLogger("kisansathi.gemini")

LANGUAGE_INSTRUCTIONS: dict[SupportedLanguage, str] = {
    SupportedLanguage.EN: "Respond in simple, clear English suitable for farmers.",
    SupportedLanguage.HI: "Respond in simple Hindi written in Devanagari script suitable for farmers.",
    SupportedLanguage.RAJ: (
        "Respond in simple Rajasthani written in Devanagari script understandable to "
        "farmers in Rajasthan (use clear local agricultural terms)."
    ),
}


def build_diagnosis_system_prompt(language: SupportedLanguage) -> str:
    """Build the safety-constrained system instruction for Gemini Vision."""
    lang_guidance = LANGUAGE_INSTRUCTIONS[language]
    return (
        "You are an agricultural crop-health assistant helping farmers in India, especially Rajasthan.\n"
        "Analyze ONLY visible evidence in the uploaded crop images and the farmer's optional notes.\n"
        "\n"
        "STRICT RULES:\n"
        "1. Examine only visible symptoms in the images. Never invent symptoms that are not visible.\n"
        "2. Distinguish carefully between disease, pest damage, nutrient_deficiency, healthy plants, and unclear.\n"
        "3. Return category 'unclear' if image quality is poor, evidence is insufficient, or the image is not a plant.\n"
        "4. Never claim certainty from an image alone. Estimate confidence conservatively (0.0 to 1.0) as an AI estimate.\n"
        "5. Include possible alternative explanations in top_alternatives when symptoms overlap.\n"
        "6. Organic treatments and cultural/preventive practices may be shared as preliminary general guidance.\n"
        "7. chemical_active_ingredients may list possible active ingredient names as identification hints ONLY.\n"
        "8. NEVER generate pesticide dosages, concentrations, spray frequencies, application schedules, mixing instructions, "
        "pesticide brand names, or claims that a chemical is legally approved for a crop.\n"
        "9. Set needs_expert_referral to true whenever image quality is poor, diagnosis is unclear, multiple conditions "
        "look similar, confidence is low (< 0.6), severity is high, or physical field inspection is required.\n"
        f"10. {lang_guidance}\n"
        "11. Preserve scientific_name in Latin binomial format and keep chemical_active_ingredients as "
        "standard active ingredient names without inventing local dosage translations.\n"
        "12. Output strictly valid JSON matching the required response schema. Enum keys (category, severity, spread_risk) "
        "must remain exact English enum strings."
    )


def build_diagnosis_user_prompt(
    *,
    crop_name: str,
    growth_stage: str | None,
    symptoms: str | None,
    district: str | None,
) -> str:
    """Build structured context prompt from farmer inputs."""
    parts = [f"Crop name: {crop_name}"]
    if growth_stage:
        parts.append(f"Growth stage: {growth_stage}")
    if district:
        parts.append(f"Region / District: {district}")
    if symptoms:
        parts.append(f"Farmer-reported symptoms: {symptoms}")
    parts.append(
        "Inspect the attached crop images carefully and return the structured JSON diagnosis."
    )
    return "\n".join(parts)


class VisionDiagnosisProvider(Protocol):
    """Protocol allowing clean dependency injection of mocked providers in tests."""

    async def analyze_crop_images(
        self,
        *,
        images: list[ValidatedImage],
        crop_name: str,
        growth_stage: str | None,
        language: SupportedLanguage,
        symptoms: str | None,
        district: str | None,
    ) -> GeminiDiagnosisPayload:
        """Analyze crop images and return a validated diagnosis payload."""
        ...


class GeminiService:
    """Calls Google Gemini Vision using google-genai without blocking the event loop."""

    def __init__(self, settings: Settings) -> None:
        self.settings = settings

    def _call_gemini_sync(
        self,
        *,
        images: list[ValidatedImage],
        crop_name: str,
        growth_stage: str | None,
        language: SupportedLanguage,
        symptoms: str | None,
        district: str | None,
    ) -> str:
        """Execute synchronous google-genai SDK call inside worker thread."""
        client = genai.Client(api_key=self.settings.gemini_api_key.strip())

        contents: list[types.Part | str] = [
            types.Part.from_bytes(data=img.data, mime_type=img.mime_type)
            for img in images
        ]
        contents.append(
            build_diagnosis_user_prompt(
                crop_name=crop_name,
                growth_stage=growth_stage,
                symptoms=symptoms,
                district=district,
            )
        )

        config = types.GenerateContentConfig(
            system_instruction=build_diagnosis_system_prompt(language),
            response_mime_type="application/json",
            response_schema=GeminiDiagnosisPayload,
            temperature=0.2,
        )

        response = client.models.generate_content(
            model=self.settings.gemini_model.strip(),
            contents=contents,
            config=config,
        )

        if not response.text:
            raise AppError(
                code="INVALID_AI_RESPONSE",
                message="Gemini Vision returned an empty diagnosis response.",
                status_code=502,
            )
        return response.text

    async def analyze_crop_images(
        self,
        *,
        images: list[ValidatedImage],
        crop_name: str,
        growth_stage: str | None,
        language: SupportedLanguage,
        symptoms: str | None,
        district: str | None,
    ) -> GeminiDiagnosisPayload:
        """Analyze crop images asynchronously with timeout and error normalization."""
        if not self.settings.is_gemini_configured:
            raise AppError(
                code="GEMINI_NOT_CONFIGURED",
                message=(
                    "AI Crop Doctor is not configured on the server. "
                    "Set GEMINI_API_KEY and GEMINI_MODEL in backend environment variables."
                ),
                status_code=503,
            )

        try:
            raw_text = await asyncio.wait_for(
                asyncio.to_thread(
                    self._call_gemini_sync,
                    images=images,
                    crop_name=crop_name,
                    growth_stage=growth_stage,
                    language=language,
                    symptoms=symptoms,
                    district=district,
                ),
                timeout=self.settings.gemini_timeout_seconds,
            )
        except asyncio.TimeoutError as exc:
            logger.warning("Gemini Vision request timed out after %.1fs", self.settings.gemini_timeout_seconds)
            raise AppError(
                code="AI_TIMEOUT",
                message="AI diagnosis timed out. Please try again with clearer or smaller photos.",
                status_code=504,
            ) from exc
        except genai_errors.APIError as exc:
            status_code = getattr(exc, "code", None)
            logger.error("Gemini API error status=%s", status_code)
            if status_code == 429:
                raise AppError(
                    code="AI_RATE_LIMITED",
                    message="AI service is currently busy. Please wait a moment and try again.",
                    status_code=429,
                ) from exc
            if status_code in (401, 403):
                raise AppError(
                    code="AI_PROVIDER_AUTH_ERROR",
                    message="AI provider rejected server credentials. Check backend configuration.",
                    status_code=502,
                ) from exc
            raise AppError(
                code="AI_PROVIDER_UNAVAILABLE",
                message="AI diagnosis provider is temporarily unavailable. Please try again shortly.",
                status_code=502,
            ) from exc
        except AppError:
            raise
        except Exception as exc:  # noqa: BLE001
            logger.error("Unexpected Gemini integration failure: %s", exc.__class__.__name__)
            raise AppError(
                code="AI_PROVIDER_UNAVAILABLE",
                message="Unable to complete AI diagnosis right now. Please try again.",
                status_code=502,
            ) from exc

        try:
            parsed_json = json.loads(raw_text)
        except json.JSONDecodeError as exc:
            logger.warning("Gemini Vision returned non-JSON response")
            raise AppError(
                code="INVALID_AI_RESPONSE",
                message="AI service returned an unreadable response. Please try again.",
                status_code=502,
            ) from exc

        try:
            return GeminiDiagnosisPayload.model_validate(parsed_json)
        except ValidationError as exc:
            logger.warning("Gemini Vision output failed schema validation: %s", exc.error_count())
            raise AppError(
                code="INVALID_AI_RESPONSE",
                message="AI diagnosis output failed validation checks. Please try again.",
                status_code=502,
            ) from exc


def get_gemini_service(settings: Settings | None = None) -> GeminiService:
    """FastAPI dependency returning configured GeminiService."""
    return GeminiService(settings or get_settings())
