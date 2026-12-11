from typing import Any

from supabase import Client, create_client

from app.config import get_settings

_admin_client: Client | None = None


def get_supabase_admin() -> Client:
    global _admin_client
    if _admin_client is None:
        settings = get_settings()
        _admin_client = create_client(settings.SUPABASE_URL, settings.SUPABASE_SERVICE_ROLE_KEY)
    return _admin_client


def verify_supabase_token(token: str) -> Any | None:
    if not token:
        return None
    settings = get_settings()
    if not settings.is_supabase_configured:
        return None
    try:
        client = get_supabase_admin()
        res = client.auth.get_user(token)
        return res.user if res and res.user else None
    except Exception:
        return None
