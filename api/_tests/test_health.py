"""Phase 0 tests for FastAPI health endpoint and standardized error handling."""

from datetime import datetime

from fastapi.testclient import TestClient

from api.index import app
from _app.core.exceptions import AppError

client = TestClient(app, raise_server_exceptions=False)


def test_health_endpoint_returns_expected_schema() -> None:
    response = client.get("/api/health")

    assert response.status_code == 200
    data = response.json()
    assert data["status"] == "ok"
    assert data["service"] == "kisansathi-api"
    assert isinstance(data["version"], str) and len(data["version"]) > 0
    assert isinstance(data["environment"], str) and len(data["environment"]) > 0

    parsed_ts = datetime.fromisoformat(data["timestamp"].replace("Z", "+00:00"))
    assert parsed_ts.tzinfo is not None


def test_unknown_route_returns_standard_404_error() -> None:
    response = client.get("/api/does-not-exist")

    assert response.status_code == 404
    body = response.json()
    assert body["error"]["code"] == "NOT_FOUND"
    assert body["error"]["status"] == 404
    assert isinstance(body["error"]["message"], str)


def test_invalid_method_on_health_returns_standard_405_error() -> None:
    response = client.post("/api/health")

    assert response.status_code == 405
    body = response.json()
    assert body["error"]["code"] == "METHOD_NOT_ALLOWED"
    assert body["error"]["status"] == 405


def test_app_error_handler_formats_response() -> None:
    @app.get("/api/_test-app-error")
    def trigger_app_error() -> None:
        raise AppError(code="BAD_INPUT", message="Invalid test input.", status_code=400)

    response = client.get("/api/_test-app-error")
    assert response.status_code == 400
    assert response.json() == {
        "error": {
            "code": "BAD_INPUT",
            "message": "Invalid test input.",
            "status": 400,
        }
    }


def test_unhandled_exception_returns_safe_500_without_leaking_details() -> None:
    @app.get("/api/_test-unhandled-error")
    def trigger_unhandled() -> None:
        raise RuntimeError("sensitive internal detail")

    response = client.get("/api/_test-unhandled-error")
    assert response.status_code == 500
    body = response.json()
    assert body["error"]["code"] == "INTERNAL_SERVER_ERROR"
    assert body["error"]["status"] == 500
    assert "sensitive internal detail" not in body["error"]["message"]
