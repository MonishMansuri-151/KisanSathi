# KisanSathi – Phase 6: Smart Treatment Recommendation Engine

## Architecture & Database Model

- `treatment_knowledge` (`TreatmentKnowledge`) stores condition-level metadata (`condition_key`, `condition_name`, `crops`, `category`).
- `treatment_records` (`TreatmentRecord`, FK `knowledge_id -> treatment_knowledge.id`) stores structured, source-attributed interventions:
  - `treatment_type`: `organic` | `biological` | `cultural` | `preventive` | `chemical_guidance`
  - `verification_status`: `verified` | `pending_review` | `rejected`
  - `language`: `en` | `hi` | `raj`
  - `is_demo`: boolean flag distinguishing curated demo data from agronomist-verified records
  - Unique constraint on `(condition_key, treatment_type, language, title)` prevents duplicate entries.

## How Records Are Created & Verified

1. Initial curated educational records are seeded via `api/_app/database/seed_treatments.py` (`python api/_app/database/seed_treatments.py`).
2. Seeded educational records are explicitly marked `is_demo=True` and `verification_status="pending_review"`. They are **never** labeled verified or government-approved without authoritative review (ICAR, State Agricultural Universities, KVKs, or official pesticide labels).
3. `rejected` records are automatically excluded by `TreatmentRepository.list_non_rejected_records()`.

## Deterministic Matching Engine (`TreatmentService`)

1. Normalizes `crop_name`, `condition_name`, and `growth_stage` (without loose fuzzy matching).
2. Blocks condition-specific treatment recommendations when `category == "unclear"` or `category == "healthy"`.
3. Requires exact normalized crop match in `affected_crops` AND exact normalized condition match (`condition_key` or `condition_name`).
4. Applies growth-stage prioritization (stage-specific records before all-stage records; incompatible growth stages excluded).
5. Resolves language with explicit fallback order (`raj -> hi -> en`, `hi -> en`, `en`) and marks Rajasthani (`raj`) records as provisional translations.
6. Sets `preliminary_only=True` when confidence `< 0.55` and `expert_review_required=True` when confidence `< 0.55`, `severity == "high"`, `category == "unclear"`, or `needs_expert_referral == True`.

## Chemical Safety & Phase 7 Integration

- In Phase 6, `recommendations.chemical_guidance` is always `[]`.
- Gemini's `chemical_active_ingredients` field is shown solely as an unverified AI hint, accompanied by `CHEMICAL_SAFETY_NOTICE`.
- Phase 7 will connect verified `Product` and `Listing` records using `VerifiedChemicalLabelGuidance` (`approved_crop`, `approved_condition`, `label_dosage`, `application_method`, `ppe`, `pre_harvest_interval`, `re_entry_period`, `precautions`, `toxicity_band`, `registration_number`).
