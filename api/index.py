"""Vercel and local ASGI entrypoint for the KisanSathi FastAPI backend."""

from pathlib import Path
import sys

API_DIR = Path(__file__).resolve().parent
if str(API_DIR) not in sys.path:
    sys.path.insert(0, str(API_DIR))

from _app.main import app  # noqa: E402, F401
