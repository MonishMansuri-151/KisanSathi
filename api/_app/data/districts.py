"""Centralized district-to-coordinate configuration for KisanSathi weather lookup.

Coordinates represent district headquarters centroids and can be extended to
additional Indian states by appending DistrictEntry items.
"""

from dataclasses import dataclass

from _app.core.exceptions import AppError


@dataclass(frozen=True)
class DistrictEntry:
    """Reference coordinates for an Indian agricultural district."""

    code: str
    name: str
    state_code: str
    state_name: str
    latitude: float
    longitude: float


# Initial Rajasthan launch districts; extensible to additional states via state_code.
DISTRICTS: tuple[DistrictEntry, ...] = (
    DistrictEntry("jaipur", "Jaipur", "RJ", "Rajasthan", 26.9124, 75.7873),
    DistrictEntry("jodhpur", "Jodhpur", "RJ", "Rajasthan", 26.2389, 73.0243),
    DistrictEntry("sikar", "Sikar", "RJ", "Rajasthan", 27.6094, 75.1398),
    DistrictEntry("bikaner", "Bikaner", "RJ", "Rajasthan", 28.0229, 73.3119),
    DistrictEntry("alwar", "Alwar", "RJ", "Rajasthan", 27.5530, 76.6346),
    DistrictEntry("ajmer", "Ajmer", "RJ", "Rajasthan", 26.4499, 74.6399),
    DistrictEntry("kota", "Kota", "RJ", "Rajasthan", 25.2138, 75.8648),
    DistrictEntry("udaipur", "Udaipur", "RJ", "Rajasthan", 24.5854, 73.7125),
    DistrictEntry("sri_ganganagar", "Sri Ganganagar", "RJ", "Rajasthan", 29.9038, 73.8772),
    DistrictEntry("hanumangarh", "Hanumangarh", "RJ", "Rajasthan", 29.5815, 74.3294),
    DistrictEntry("barmer", "Barmer", "RJ", "Rajasthan", 25.7521, 71.3967),
    DistrictEntry("jaisalmer", "Jaisalmer", "RJ", "Rajasthan", 26.9157, 70.9083),
    DistrictEntry("nagaur", "Nagaur", "RJ", "Rajasthan", 27.2020, 73.7339),
    DistrictEntry("pali", "Pali", "RJ", "Rajasthan", 25.7711, 73.3234),
    DistrictEntry("bharatpur", "Bharatpur", "RJ", "Rajasthan", 27.2152, 77.5030),
    DistrictEntry("bhilwara", "Bhilwara", "RJ", "Rajasthan", 25.3407, 74.6313),
    DistrictEntry("chittorgarh", "Chittorgarh", "RJ", "Rajasthan", 24.8887, 74.6269),
    DistrictEntry("jhunjhunu", "Jhunjhunu", "RJ", "Rajasthan", 28.1289, 75.3981),
    DistrictEntry("churu", "Churu", "RJ", "Rajasthan", 28.2925, 74.9707),
    DistrictEntry("tonk", "Tonk", "RJ", "Rajasthan", 26.1664, 75.7885),
)

_DISTRICT_BY_KEY: dict[str, DistrictEntry] = {}
for _entry in DISTRICTS:
    _DISTRICT_BY_KEY[_entry.code.lower()] = _entry
    _DISTRICT_BY_KEY[_entry.name.lower()] = _entry


def list_districts(state_code: str | None = None) -> list[DistrictEntry]:
    """Return configured districts sorted by name, optionally filtered by state code."""
    items = list(DISTRICTS)
    if state_code:
        target = state_code.strip().upper()
        items = [d for d in items if d.state_code.upper() == target]
    return sorted(items, key=lambda item: item.name)


def resolve_district(district_query: str) -> DistrictEntry:
    """Resolve a district code or name to its coordinates, raising AppError if unknown."""
    normalized = " ".join(district_query.strip().lower().split())
    slug_variant = normalized.replace(" ", "_").replace("-", "_")
    match = _DISTRICT_BY_KEY.get(normalized) or _DISTRICT_BY_KEY.get(slug_variant)
    if match is None:
        raise AppError(
            code="UNKNOWN_DISTRICT",
            message=(
                f"District '{district_query.strip()}' is not in the supported weather directory. "
                "Please choose a listed district or use current device coordinates."
            ),
            status_code=400,
        )
    return match
