import json
import logging
import os
import re
from dataclasses import dataclass
from typing import Any

import firebase_admin
from firebase_admin import auth as firebase_auth
from firebase_admin import credentials
from google.auth.transport import requests as google_requests
from google.oauth2 import id_token as google_id_token

from app.config import get_settings
from app.supabase_client import get_supabase_admin

logger = logging.getLogger("chatsphere.firebase")
_GOOGLE_REQUEST = google_requests.Request()


@dataclass
class AuthenticatedUser:
    id: str
    firebase_uid: str
    email: str
    username: str
    full_name: str
    avatar_url: str | None = None


def _has_service_account_creds() -> bool:
    settings = get_settings()
    if firebase_admin._apps:
        return True
    try:
        if settings.FIREBASE_SERVICE_ACCOUNT_JSON:
            info = json.loads(settings.FIREBASE_SERVICE_ACCOUNT_JSON)
            cred = credentials.Certificate(info)
            firebase_admin.initialize_app(cred)
            return True
        if os.environ.get("GOOGLE_APPLICATION_CREDENTIALS"):
            firebase_admin.initialize_app()
            return True
    except Exception as exc:
        logger.warning("Failed to initialize Firebase Admin with credentials: %s", exc)
    return False


def _sanitize_username(raw: str, uid: str) -> str:
    cleaned = re.sub(r"[^a-z0-9_]", "", raw.lower())
    if len(cleaned) >= 3:
        return cleaned[:24]
    return f"user_{re.sub(r'[^a-z0-9]', '', uid.lower())[:10]}"


def resolve_or_create_profile(
    decoded: dict[str, Any],
    preferred_username: str | None = None,
    preferred_full_name: str | None = None,
    preferred_avatar_url: str | None = None,
) -> AuthenticatedUser:
    fb_uid = str(decoded.get("uid") or decoded.get("user_id") or decoded.get("sub") or "")
    email = str(decoded.get("email") or f"{fb_uid}@firebase.local")
    full_name = preferred_full_name or str(decoded.get("name") or "")
    avatar_url = preferred_avatar_url or decoded.get("picture")

    settings = get_settings()
    if not settings.is_supabase_configured:
        return AuthenticatedUser(
            id=fb_uid,
            firebase_uid=fb_uid,
            email=email,
            username=_sanitize_username(preferred_username or email.split("@")[0], fb_uid),
            full_name=full_name,
            avatar_url=avatar_url,
        )

    client = get_supabase_admin()
    existing = (
        client.table("profiles")
        .select("*")
        .eq("firebase_uid", fb_uid)
        .maybe_single()
        .execute()
    )
    if existing and existing.data:
        row = existing.data
        return AuthenticatedUser(
            id=row["id"],
            firebase_uid=fb_uid,
            email=row["email"],
            username=row["username"],
            full_name=row["full_name"],
            avatar_url=row.get("avatar_url"),
        )

    username = _sanitize_username(preferred_username or email.split("@")[0], fb_uid)
    inserted = (
        client.table("profiles")
        .insert(
            {
                "firebase_uid": fb_uid,
                "username": username,
                "full_name": full_name,
                "email": email,
                "avatar_url": avatar_url,
            }
        )
        .select("*")
        .single()
        .execute()
    )
    row = inserted.data
    return AuthenticatedUser(
        id=row["id"],
        firebase_uid=fb_uid,
        email=row["email"],
        username=row["username"],
        full_name=row["full_name"],
        avatar_url=row.get("avatar_url"),
    )


def verify_firebase_token(token: str) -> AuthenticatedUser | None:
    if not token:
        return None
    settings = get_settings()
    try:
        if _has_service_account_creds():
            decoded = firebase_auth.verify_id_token(token)
        elif settings.FIREBASE_PROJECT_ID:
            decoded = google_id_token.verify_firebase_token(
                token, _GOOGLE_REQUEST, audience=settings.FIREBASE_PROJECT_ID
            )
        else:
            logger.warning("FIREBASE_PROJECT_ID is not configured")
            return None

        return resolve_or_create_profile(decoded)
    except Exception as exc:
        logger.warning("Firebase token verification or profile sync failed: %s", exc)
        return None
