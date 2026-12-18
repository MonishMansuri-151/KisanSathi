"""Security constants and PII-safe logging helpers."""

from enum import StrEnum


class UserRole(StrEnum):
    """Supported authorization roles in KisanSathi."""

    FARMER = "farmer"
    SELLER = "seller"
    ADMIN = "admin"


class SupportedLanguage(StrEnum):
    """Supported UI and diagnosis languages."""

    EN = "en"
    HI = "hi"
    RAJ = "raj"


def redact_identifier(value: str | None) -> str:
    """Mask email or phone values before writing diagnostic logs."""
    if not value:
        return "<none>"
    if len(value) <= 4:
        return "****"
    return f"{value[:2]}***{value[-2:]}"
