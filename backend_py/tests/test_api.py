from fastapi.testclient import TestClient

from app.security import sanitize_text, validate_uploaded_file
from main import fastapi_app

client = TestClient(fastapi_app)


def test_health_check() -> None:
    res = client.get("/health")
    assert res.status_code == 200
    body = res.json()
    assert body["status"] == "ok"
    assert body["service"] == "chatsphere-python-backend"
    assert res.headers.get("X-Content-Type-Options") == "nosniff"


def test_readiness_check() -> None:
    res = client.get("/health/ready")
    assert res.status_code == 200
    assert res.json()["status"] == "ready"


def test_protected_route_requires_auth() -> None:
    res = client.get("/api/conversations")
    assert res.status_code == 401
    assert "Missing or invalid Authorization" in res.json()["detail"]


def test_username_validation() -> None:
    res = client.get("/api/auth/check-username", params={"username": "INVALID NAME!"})
    assert res.status_code == 422


def test_xss_sanitization_and_file_validation() -> None:
    assert sanitize_text("<script>alert(1)</script>") == "&lt;script&gt;alert(1)&lt;/script&gt;"

    bad_ok, bad_reason = validate_uploaded_file(
        "payload.exe", "application/x-msdownload", 1024, 10 * 1024 * 1024
    )
    assert bad_ok is False
    assert bad_reason is not None

    good_ok, good_reason = validate_uploaded_file(
        "avatar.png", "image/png", 2048, 10 * 1024 * 1024
    )
    assert good_ok is True
    assert good_reason is None
