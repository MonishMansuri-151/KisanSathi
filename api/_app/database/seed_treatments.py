"""Idempotent seed script for curated DEMO / pending_review treatment records.

IMPORTANT: All seeded entries are clearly marked `is_demo=True` and
`verification_status="pending_review"` until reviewed by a qualified agronomist.
"""

from pathlib import Path
import sys
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

API_DIR = Path(__file__).resolve().parents[2]
if str(API_DIR) not in sys.path:
    sys.path.insert(0, str(API_DIR))

from _app.database.session import get_session_factory  # noqa: E402
from _app.models.treatment_knowledge import (  # noqa: E402
    TreatmentKnowledge,
    TreatmentRecord,
)

DEMO_SOURCE_NAME = "KisanSathi Curated Demo Dataset (Pending Agronomist Review)"

DEMO_CONDITIONS: list[dict[str, Any]] = [
    {
        "condition_key": "tomato_early_blight",
        "condition_name": "Early Blight",
        "crops": ["Tomato"],
        "category": "disease",
        "records": [
            {
                "treatment_type": "cultural",
                "language": "en",
                "title": "Sanitation and Basal Irrigation",
                "description": "Reduce leaf wetness and remove heavily spotted lower foliage.",
                "instructions": [
                    "Prune lower leaves showing dark concentric spots and dispose of them away from the field.",
                    "Irrigate at the root zone in the morning instead of overhead sprinkling.",
                ],
                "precautions": [
                    "Do not compost infected crop debris back into tomato beds.",
                    "Wash hands and pruning tools after handling affected plants.",
                ],
                "applicable_growth_stages": ["Vegetative", "Flowering", "Fruiting / Podding"],
            },
            {
                "treatment_type": "preventive",
                "language": "en",
                "title": "Crop Rotation and Spacing",
                "description": "Prevent soil-borne spore buildup across planting seasons.",
                "instructions": [
                    "Avoid planting tomato, potato, or brinjal in the same plot for consecutive seasons.",
                    "Maintain adequate spacing and stake plants to improve air circulation.",
                ],
                "precautions": [
                    "Prevention practices reduce disease pressure but do not guarantee immunity.",
                ],
                "applicable_growth_stages": [],
            },
            {
                "treatment_type": "biological",
                "language": "en",
                "title": "Approved Bio-Fungicide Consultation",
                "description": "Explore locally available biological antagonists with KVK guidance.",
                "instructions": [
                    "Consult your local Krishi Vigyan Kendra regarding Trichoderma-based soil or nursery management.",
                ],
                "precautions": [
                    "Use only registered biological formulations and follow package label instructions.",
                ],
                "applicable_growth_stages": ["Seedling", "Vegetative"],
            },
            {
                "treatment_type": "organic",
                "language": "en",
                "title": "Organic Canopy Hygiene",
                "description": "Support plant vigor using balanced organic nutrition and mulching.",
                "instructions": [
                    "Apply clean organic mulch around the plant base to reduce soil splash onto lower leaves.",
                ],
                "precautions": [
                    "Organic hygiene slows spread but cannot cure severe infections alone.",
                ],
                "applicable_growth_stages": [],
            },
            {
                "treatment_type": "cultural",
                "language": "hi",
                "title": "संक्रमित पत्तियों की छंटाई और जड़ सिंचाई",
                "description": "पत्तियों की नमी कम करें और नीचे की प्रभावित पत्तियों को हटाएं।",
                "instructions": [
                    "नीचे की जिन पत्तियों पर गोल काले धब्बे हों उन्हें काटकर खेत से दूर नष्ट करें।",
                    "ऊपर से पानी देने के बजाय सुबह के समय जड़ के पास सिंचाई करें।",
                ],
                "precautions": [
                    "रोगग्रस्त पत्तियों को खाद के गड्ढे में न डालें।",
                ],
                "applicable_growth_stages": ["Vegetative", "Flowering", "Fruiting / Podding"],
            },
            {
                "treatment_type": "preventive",
                "language": "hi",
                "title": "फसल चक्र और पौधों के बीच दूरी",
                "description": "अगले मौसम में रोग के फैलाव को कम करने के उपाय।",
                "instructions": [
                    "एक ही खेत में लगातार टमाटर, आलू या बैंगन न लगाएं।",
                    "हवा के प्रवाह के लिए पौधों को सहारा दें और उचित दूरी रखें।",
                ],
                "precautions": [
                    "रोकथाम के उपाय जोखिम कम करते हैं, रोग न होने की गारंटी नहीं देते।",
                ],
                "applicable_growth_stages": [],
            },
            {
                "treatment_type": "cultural",
                "language": "raj",
                "title": "खराब पांदड़ा हटावणो अर जड़ में सिंचाई",
                "description": "नीचे रा दाग आला पांदड़ा हटावो अर सुबह जड़ में पाणी दो।",
                "instructions": [
                    "काळा चक्कर आला नीचे रा पांदड़ा तोड़कर खेत सूं बारै कर दो।",
                    "ऊपर सूं छिड़काव री बजाय जड़ रे पास सिंचाई करो।",
                ],
                "precautions": [
                    "रोग आला पांदड़ा खाद में मत डालो। (प्रोविजनल अनुवाद)",
                ],
                "applicable_growth_stages": ["Vegetative", "Flowering"],
            },
        ],
    },
    {
        "condition_key": "wheat_yellow_rust",
        "condition_name": "Yellow Rust",
        "crops": ["Wheat"],
        "category": "disease",
        "records": [
            {
                "treatment_type": "cultural",
                "language": "en",
                "title": "Early Field Monitoring and Resistant Seed Planning",
                "description": "Monitor cool, humid field pockets early and avoid excessive nitrogen.",
                "instructions": [
                    "Inspect shaded and cooler parts of the field weekly during winter.",
                    "Avoid over-applying nitrogen fertilizer which encourages dense, rust-prone foliage.",
                ],
                "precautions": [
                    "Do not brush heavily infected plants and walk straight into healthy fields.",
                ],
                "applicable_growth_stages": ["Vegetative", "Flowering"],
            },
            {
                "treatment_type": "preventive",
                "language": "en",
                "title": "Use Certified Rust-Tolerant Varieties",
                "description": "Preventive variety selection before sowing reduces yellow rust risk.",
                "instructions": [
                    "Obtain regionally recommended rust-tolerant wheat varieties from certified seed agencies.",
                ],
                "precautions": [
                    "Consult your district agriculture office if yellow stripes appear before heading.",
                ],
                "applicable_growth_stages": [],
            },
            {
                "treatment_type": "cultural",
                "language": "hi",
                "title": "शीतकालीन निगरानी और संतुलित उर्वरक",
                "description": "ठंडे और नमी वाले खेत के हिस्सों की नियमित जांच करें।",
                "instructions": [
                    "सर्दियों में सप्ताह में एक बार फसल की पत्तियों पर पीली धारियों की जांच करें।",
                    "अत्यधिक नाइट्रोजन उर्वरक के प्रयोग से बचें।",
                ],
                "precautions": [
                    "पीला रतुआ दिखने पर तुरंत नजदीकी कृषि विज्ञान केंद्र से संपर्क करें।",
                ],
                "applicable_growth_stages": ["Vegetative", "Flowering"],
            },
        ],
    },
    {
        "condition_key": "mustard_aphid",
        "condition_name": "Mustard Aphid",
        "crops": ["Mustard"],
        "category": "pest",
        "records": [
            {
                "treatment_type": "cultural",
                "language": "en",
                "title": "Early Infestation Clipping and Field Hygiene",
                "description": "Manage localized aphid colonies on early flower shoots.",
                "instructions": [
                    "Monitor crop borders and young twigs during cloudy winter days.",
                    "Clip and destroy isolated heavily infested shoots early before colonies spread.",
                ],
                "precautions": [
                    "Avoid spraying during peak bee foraging hours if flowering is underway.",
                ],
                "applicable_growth_stages": ["Vegetative", "Flowering", "Fruiting / Podding"],
            },
            {
                "treatment_type": "biological",
                "language": "en",
                "title": "Conserve Natural Predators",
                "description": "Protect ladybird beetles and syrphid flies that feed on aphids.",
                "instructions": [
                    "Check for natural predators such as ladybird beetles before deciding on intervention.",
                ],
                "precautions": [
                    "Unnecessary broad-spectrum sprays eliminate beneficial predator insects.",
                ],
                "applicable_growth_stages": ["Flowering", "Fruiting / Podding"],
            },
            {
                "treatment_type": "organic",
                "language": "en",
                "title": "Yellow Sticky Traps for Monitoring",
                "description": "Use yellow sticky traps to monitor early winged aphid arrival.",
                "instructions": [
                    "Install yellow sticky traps near field edges to detect early pest build-up.",
                ],
                "precautions": [
                    "Traps assist monitoring and low-level suppression; consult an expert if threshold is crossed.",
                ],
                "applicable_growth_stages": ["Vegetative", "Flowering"],
            },
            {
                "treatment_type": "cultural",
                "language": "hi",
                "title": "शुरुआती टहनियों की जांच और मित्र कीट संरक्षण",
                "description": "सरसों में माहू (चेपा) के शुरुआती प्रकोप की रोकथाम।",
                "instructions": [
                    "बादल वाले दिनों में खेत की मेड़ और ऊपरी टहनियों की नियमित जांच करें।",
                    "सीमित टहनियों पर प्रकोप होने पर उन्हें सावधानी से तोड़कर नष्ट करें।",
                ],
                "precautions": [
                    "फूल आने की अवस्था में मधुमक्खियों के समय छिड़काव न करें।",
                ],
                "applicable_growth_stages": ["Vegetative", "Flowering", "Fruiting / Podding"],
            },
        ],
    },
]


def seed_demo_treatments(db: Session) -> dict[str, int]:
    """Insert curated DEMO / pending_review treatment knowledge idempotently."""
    created_conditions = 0
    created_records = 0

    for item in DEMO_CONDITIONS:
        knowledge = db.scalar(
            select(TreatmentKnowledge).where(
                TreatmentKnowledge.condition_key == item["condition_key"]
            )
        )
        if knowledge is None:
            knowledge = TreatmentKnowledge(
                condition_key=item["condition_key"],
                condition_name=item["condition_name"],
                crops=item["crops"],
                category=item["category"],
                organic_json={},
                preventive_json={},
                chemical_active_ingredients_json=[],
                translations_json={},
            )
            db.add(knowledge)
            db.flush()
            created_conditions += 1
        elif not knowledge.condition_name:
            knowledge.condition_name = item["condition_name"]

        for rec in item["records"]:
            existing = db.scalar(
                select(TreatmentRecord).where(
                    TreatmentRecord.condition_key == item["condition_key"],
                    TreatmentRecord.treatment_type == rec["treatment_type"],
                    TreatmentRecord.language == rec["language"],
                    TreatmentRecord.title == rec["title"],
                )
            )
            if existing is not None:
                continue

            db.add(
                TreatmentRecord(
                    knowledge_id=knowledge.id,
                    condition_key=item["condition_key"],
                    condition_name=item["condition_name"],
                    affected_crops=item["crops"],
                    treatment_type=rec["treatment_type"],
                    title=rec["title"],
                    description=rec["description"],
                    instructions=rec["instructions"],
                    precautions=rec["precautions"],
                    applicable_growth_stages=rec["applicable_growth_stages"],
                    source_name=DEMO_SOURCE_NAME,
                    source_url=None,
                    source_type="educational_demo",
                    language=rec["language"],
                    verification_status="pending_review",
                    is_demo=True,
                )
            )
            created_records += 1

    db.commit()
    return {
        "created_conditions": created_conditions,
        "created_records": created_records,
    }


def main() -> None:
    session_factory = get_session_factory()
    with session_factory() as db:
        summary = seed_demo_treatments(db)
        print(f"Treatment seed complete: {summary}")


if __name__ == "__main__":
    main()
