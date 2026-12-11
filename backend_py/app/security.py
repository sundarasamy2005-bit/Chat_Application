import html
import logging
import time
from collections import defaultdict
from typing import Any

from fastapi import Depends, HTTPException, Request, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from starlette.middleware.base import BaseHTTPMiddleware

from app.config import get_settings
from app.firebase_auth import verify_firebase_token
from app.supabase_client import get_supabase_admin

logger = logging.getLogger("chatsphere")
bearer_scheme = HTTPBearer(auto_error=False)

ALLOWED_MIME_TYPES = {
    "image/png",
    "image/jpeg",
    "image/webp",
    "image/gif",
    "application/pdf",
    "text/plain",
    "text/csv",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "application/zip",
}

BLOCKED_EXTENSIONS = {
    "exe",
    "bat",
    "cmd",
    "sh",
    "ps1",
    "msi",
    "dll",
    "js",
    "mjs",
    "cjs",
    "vbs",
    "scr",
    "com",
    "jar",
    "php",
    "py",
}


def sanitize_text(value: str) -> str:
    return html.escape(value.strip(), quote=True)


def validate_uploaded_file(
    filename: str, content_type: str, size: int, max_bytes: int
) -> tuple[bool, str | None]:
    ext = filename.rsplit(".", 1)[-1].lower() if "." in filename else ""
    if ext in BLOCKED_EXTENSIONS:
        return False, f"Executable or script file (.{ext}) is forbidden."
    if not (
        content_type.startswith("image/")
        or content_type.startswith("audio/")
        or content_type in ALLOWED_MIME_TYPES
    ):
        return False, f"Unsupported file type: {content_type}"
    if size <= 0 or size > max_bytes:
        return False, f"File size must be between 1 byte and {max_bytes} bytes."
    return True, None


async def require_auth(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
) -> Any:
    if not credentials or credentials.scheme.lower() != "bearer" or not credentials.credentials:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Missing or invalid Authorization header",
        )
    user = verify_firebase_token(credentials.credentials.strip())
    if not user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired Firebase access token",
        )
    return user


def record_audit_log(
    action: str,
    target_type: str,
    actor_id: str | None = None,
    target_id: str | None = None,
    metadata: dict[str, Any] | None = None,
) -> None:
    logger.info("Audit action=%s target=%s:%s actor=%s", action, target_type, target_id, actor_id)
    settings = get_settings()
    if not settings.is_supabase_configured:
        return
    try:
        get_supabase_admin().table("audit_logs").insert(
            {
                "actor_id": actor_id,
                "action": action,
                "target_type": target_type,
                "target_id": target_id,
                "metadata": metadata or {},
            }
        ).execute()
    except Exception as exc:
        logger.warning("Failed to persist audit log: %s", exc)


class SecurityAndRateLimitMiddleware(BaseHTTPMiddleware):
    def __init__(self, app: Any) -> None:
        super().__init__(app)
        self._hits: dict[str, list[float]] = defaultdict(list)

    async def dispatch(self, request: Request, call_next: Any) -> Any:
        settings = get_settings()
        if request.url.path.startswith("/api"):
            client_ip = request.client.host if request.client else "unknown"
            now = time.monotonic()
            window_sec = settings.RATE_LIMIT_WINDOW_MS / 1000.0
            recent = [t for t in self._hits[client_ip] if now - t < window_sec]
            if len(recent) >= settings.RATE_LIMIT_MAX_REQUESTS:
                from fastapi.responses import JSONResponse

                return JSONResponse(
                    status_code=429,
                    content={"error": "Too many requests, please try again later."},
                )
            recent.append(now)
            self._hits[client_ip] = recent

        response = await call_next(request)
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["X-Frame-Options"] = "DENY"
        response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
        return response
