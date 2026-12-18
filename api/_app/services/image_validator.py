"""Binary image upload validation using magic-byte signatures."""

from dataclasses import dataclass

from fastapi import UploadFile

from _app.core.exceptions import AppError

MAX_IMAGES_PER_REQUEST = 3


@dataclass(frozen=True)
class ValidatedImage:
    """In-memory validated image payload ready for Gemini Vision."""

    data: bytes
    mime_type: str


def detect_image_mime_type(data: bytes) -> str | None:
    """Inspect magic bytes to identify JPEG, PNG, or WebP without trusting filenames."""
    if len(data) < 12:
        return None

    if data[:3] == b"\xff\xd8\xff":
        return "image/jpeg"

    if data[:8] == b"\x89PNG\r\n\x1a\n":
        return "image/png"

    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "image/webp"

    return None


async def validate_uploaded_images(
    files: list[UploadFile],
    *,
    max_bytes_per_image: int,
) -> list[ValidatedImage]:
    """Validate count, non-empty size cap, and binary magic bytes for uploaded images."""
    if not files:
        raise AppError(
            code="IMAGES_REQUIRED",
            message="Please upload at least 1 crop image (up to 3 images).",
            status_code=400,
        )

    if len(files) > MAX_IMAGES_PER_REQUEST:
        raise AppError(
            code="TOO_MANY_IMAGES",
            message=f"A maximum of {MAX_IMAGES_PER_REQUEST} images is allowed per diagnosis.",
            status_code=400,
        )

    validated: list[ValidatedImage] = []
    for index, upload in enumerate(files, start=1):
        try:
            # Read one byte past the limit to reject oversized files immediately.
            raw = await upload.read(max_bytes_per_image + 1)
        finally:
            await upload.close()

        if len(raw) == 0:
            raise AppError(
                code="EMPTY_IMAGE_FILE",
                message=f"Uploaded image #{index} is empty.",
                status_code=400,
            )

        if len(raw) > max_bytes_per_image:
            max_mb = round(max_bytes_per_image / (1024 * 1024), 1)
            raise AppError(
                code="IMAGE_TOO_LARGE",
                message=f"Image #{index} exceeds the maximum allowed size of {max_mb} MB.",
                status_code=413,
            )

        mime_type = detect_image_mime_type(raw)
        if mime_type is None:
            raise AppError(
                code="UNSUPPORTED_IMAGE_FORMAT",
                message=f"Image #{index} is corrupted or not a valid JPEG, PNG, or WebP file.",
                status_code=400,
            )

        validated.append(ValidatedImage(data=raw, mime_type=mime_type))

    return validated
