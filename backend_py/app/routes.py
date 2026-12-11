import re
import time
from datetime import UTC, datetime
from typing import Any

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile, status

from app.config import get_settings
from app.schemas import (
    AddMemberRequest,
    CreateConversationRequest,
    EditMessageRequest,
    ReactionRequest,
    ReportUserRequest,
    SendMessageRequest,
    SyncContactsRequest,
    SyncProfileRequest,
    UpdateConversationRequest,
    UpdateProfileRequest,
)
from app.security import (
    record_audit_log,
    require_auth,
    sanitize_text,
    validate_uploaded_file,
)
from app.services import (
    assert_conversation_admin,
    assert_conversation_member,
    create_message_record,
    create_or_get_conversation,
    list_user_conversations,
)
from app.supabase_client import get_supabase_admin

START_TIME = time.monotonic()

health_router = APIRouter(prefix="/health", tags=["Health"])
auth_router = APIRouter(prefix="/api/auth", tags=["Auth"])
users_router = APIRouter(prefix="/api/users", tags=["Users"])
conversations_router = APIRouter(prefix="/api/conversations", tags=["Conversations"])
messages_router = APIRouter(prefix="/api/messages", tags=["Messages"])
contacts_router = APIRouter(prefix="/api/contacts", tags=["Contacts"])


@health_router.get("")
@health_router.get("/")
async def health_check() -> dict[str, Any]:
    return {
        "status": "ok",
        "service": "chatsphere-python-backend",
        "uptimeSeconds": round(time.monotonic() - START_TIME),
        "timestamp": datetime.now(UTC).isoformat(),
    }


@health_router.get("/ready")
async def readiness_check() -> dict[str, Any]:
    settings = get_settings()
    redis_status = "disabled"
    if settings.REDIS_URL:
        try:
            import redis.asyncio as aioredis

            client = aioredis.from_url(settings.REDIS_URL)
            await client.ping()
            await client.aclose()
            redis_status = "connected"
        except Exception:
            redis_status = "disconnected"

    return {
        "status": "ready",
        "supabaseConfigured": settings.is_supabase_configured,
        "redis": redis_status,
    }


# ---------------- Auth ----------------


@auth_router.get("/check-username")
async def check_username(
    username: str = Query(..., min_length=3, max_length=24, pattern=r"^[a-z0-9_]{3,24}$"),
) -> dict[str, Any]:
    clean = username.strip().lower()
    res = (
        get_supabase_admin()
        .table("profiles")
        .select("id")
        .eq("username", clean)
        .maybe_single()
        .execute()
    )
    return {"username": clean, "available": not (res and res.data)}


@auth_router.get("/session")
async def get_session(user: Any = Depends(require_auth)) -> dict[str, Any]:
    return {"user": user}


@auth_router.post("/sync-profile")
async def sync_profile(
    body: SyncProfileRequest,
    user: Any = Depends(require_auth),
) -> dict[str, Any]:
    updates: dict[str, Any] = {}
    if body.username:
        updates["username"] = body.username
    if body.full_name:
        updates["full_name"] = sanitize_text(body.full_name)
    if body.avatar_url:
        updates["avatar_url"] = body.avatar_url

    if updates:
        res = (
            get_supabase_admin()
            .table("profiles")
            .update(updates)
            .eq("id", user.id)
            .select("*")
            .single()
            .execute()
        )
        return {"profile": res.data}

    res = (
        get_supabase_admin()
        .table("profiles")
        .select("*")
        .eq("id", user.id)
        .single()
        .execute()
    )
    return {"profile": res.data}


# ---------------- Users ----------------


@users_router.get("/me")
async def get_my_profile(user: Any = Depends(require_auth)) -> dict[str, Any]:
    res = (
        get_supabase_admin()
        .table("profiles")
        .select("*")
        .eq("id", user.id)
        .single()
        .execute()
    )
    return {"profile": res.data}


@users_router.patch("/me")
async def update_my_profile(
    body: UpdateProfileRequest,
    user: Any = Depends(require_auth),
) -> dict[str, Any]:
    updates: dict[str, Any] = {}
    if body.full_name is not None:
        updates["full_name"] = sanitize_text(body.full_name)
    if body.bio is not None:
        updates["bio"] = sanitize_text(body.bio)
    if body.phone is not None:
        updates["phone"] = re.sub(r"[^0-9+]", "", body.phone.strip())
    if body.username is not None:
        updates["username"] = body.username

    res = (
        get_supabase_admin()
        .table("profiles")
        .update(updates)
        .eq("id", user.id)
        .select("*")
        .single()
        .execute()
    )
    record_audit_log("profile.updated", "profile", actor_id=user.id, target_id=user.id)
    return {"profile": res.data}


@users_router.post("/me/avatar")
async def upload_avatar(
    avatar: UploadFile = File(...),
    user: Any = Depends(require_auth),
) -> dict[str, Any]:
    content = await avatar.read()
    ok, reason = validate_uploaded_file(
        avatar.filename or "avatar.png",
        avatar.content_type or "",
        len(content),
        5 * 1024 * 1024,
    )
    if not ok or not (avatar.content_type or "").startswith("image/"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=reason or "Only PNG, JPEG, or WebP images are allowed",
        )

    ext = (avatar.filename or "png").rsplit(".", 1)[-1].lower()
    path = f"{user.id}/avatar-{int(time.time() * 1000)}.{ext}"
    client = get_supabase_admin()
    client.storage.from_("avatars").upload(
        path, content, {"content-type": avatar.content_type, "upsert": "true"}
    )
    pub_url = client.storage.from_("avatars").get_public_url(path)
    res = (
        client.table("profiles")
        .update({"avatar_url": pub_url})
        .eq("id", user.id)
        .select("*")
        .single()
        .execute()
    )
    return {"profile": res.data}


@users_router.get("/search")
async def search_users(
    q: str = Query(default=""),
    user: Any = Depends(require_auth),
) -> dict[str, Any]:
    query = q.strip()
    if len(query) < 2:
        return {"users": []}
    res = (
        get_supabase_admin()
        .table("profiles")
        .select("id, username, full_name, avatar_url, bio")
        .neq("id", user.id)
        .or_(f"username.ilike.%{query}%,full_name.ilike.%{query}%")
        .limit(20)
        .execute()
    )
    return {"users": res.data or []}


@users_router.get("/{user_id}")
async def get_user_details(
    user_id: str,
    _user: Any = Depends(require_auth),
) -> dict[str, Any]:
    res = (
        get_supabase_admin()
        .table("profiles")
        .select("id, username, full_name, avatar_url, bio, created_at")
        .eq("id", user_id)
        .single()
        .execute()
    )
    if not res or not res.data:
        raise HTTPException(status_code=404, detail="User not found")
    return {"user": res.data}


@users_router.post("/{user_id}/block", status_code=201)
async def block_user(user_id: str, user: Any = Depends(require_auth)) -> dict[str, bool]:
    if user_id == user.id:
        raise HTTPException(status_code=400, detail="Cannot block yourself")
    get_supabase_admin().table("blocked_users").upsert(
        {"blocker_id": user.id, "blocked_id": user_id},
        on_conflict="blocker_id,blocked_id",
    ).execute()
    record_audit_log("user.blocked", "profile", actor_id=user.id, target_id=user_id)
    return {"blocked": True}


@users_router.delete("/{user_id}/block")
async def unblock_user(user_id: str, user: Any = Depends(require_auth)) -> dict[str, bool]:
    (
        get_supabase_admin()
        .table("blocked_users")
        .delete()
        .eq("blocker_id", user.id)
        .eq("blocked_id", user_id)
        .execute()
    )
    return {"blocked": False}


@users_router.post("/{user_id}/report", status_code=201)
async def report_user(
    user_id: str,
    body: ReportUserRequest,
    user: Any = Depends(require_auth),
) -> dict[str, bool]:
    clean_reason = sanitize_text(body.reason)
    get_supabase_admin().table("user_reports").insert(
        {"reporter_id": user.id, "reported_id": user_id, "reason": clean_reason}
    ).execute()
    record_audit_log(
        "user.reported",
        "profile",
        actor_id=user.id,
        target_id=user_id,
        metadata={"reason": clean_reason},
    )
    return {"reported": True}


# ---------------- Conversations ----------------


@conversations_router.get("")
@conversations_router.get("/")
async def get_conversations(user: Any = Depends(require_auth)) -> dict[str, Any]:
    return {"conversations": list_user_conversations(user.id)}


@conversations_router.post("", status_code=201)
@conversations_router.post("/", status_code=201)
async def create_conversation(
    body: CreateConversationRequest,
    user: Any = Depends(require_auth),
) -> dict[str, Any]:
    conv = create_or_get_conversation(
        creator_id=user.id,
        conversation_type=body.conversation_type,
        member_ids=[str(m) for m in body.memberIds],
        name=body.name,
    )
    return {"conversation": conv}


@conversations_router.patch("/{conversation_id}")
async def update_conversation(
    conversation_id: str,
    body: UpdateConversationRequest,
    user: Any = Depends(require_auth),
) -> dict[str, Any]:
    assert_conversation_admin(conversation_id, user.id)
    res = (
        get_supabase_admin()
        .table("conversations")
        .update({"name": sanitize_text(body.name)})
        .eq("id", conversation_id)
        .select("*")
        .single()
        .execute()
    )
    return {"conversation": res.data}


@conversations_router.post("/{conversation_id}/members", status_code=201)
async def add_group_member(
    conversation_id: str,
    body: AddMemberRequest,
    user: Any = Depends(require_auth),
) -> dict[str, Any]:
    assert_conversation_admin(conversation_id, user.id)
    res = (
        get_supabase_admin()
        .table("conversation_members")
        .upsert(
            {"conversation_id": conversation_id, "user_id": str(body.userId), "role": body.role},
            on_conflict="conversation_id,user_id",
        )
        .select("*")
        .single()
        .execute()
    )
    record_audit_log(
        "group.member_added",
        "conversation",
        actor_id=user.id,
        target_id=conversation_id,
        metadata={"addedUserId": str(body.userId)},
    )
    return {"member": res.data}


@conversations_router.delete("/{conversation_id}/members/{target_user_id}")
async def remove_group_member(
    conversation_id: str,
    target_user_id: str,
    user: Any = Depends(require_auth),
) -> dict[str, bool]:
    assert_conversation_admin(conversation_id, user.id)
    (
        get_supabase_admin()
        .table("conversation_members")
        .delete()
        .eq("conversation_id", conversation_id)
        .eq("user_id", target_user_id)
        .execute()
    )
    record_audit_log(
        "group.member_removed",
        "conversation",
        actor_id=user.id,
        target_id=conversation_id,
        metadata={"removedUserId": target_user_id},
    )
    return {"removed": True}


@conversations_router.post("/{conversation_id}/leave")
async def leave_group(conversation_id: str, user: Any = Depends(require_auth)) -> dict[str, bool]:
    assert_conversation_member(conversation_id, user.id)
    (
        get_supabase_admin()
        .table("conversation_members")
        .delete()
        .eq("conversation_id", conversation_id)
        .eq("user_id", user.id)
        .execute()
    )
    return {"left": True}


# ---------------- Messages ----------------


@messages_router.get("/conversation/{conversation_id}")
async def get_message_history(
    conversation_id: str,
    limit: int = Query(default=50, ge=1, le=100),
    before: str | None = Query(default=None),
    user: Any = Depends(require_auth),
) -> dict[str, Any]:
    assert_conversation_member(conversation_id, user.id)
    client = get_supabase_admin()
    q = (
        client.table("messages")
        .select(
            "*, sender:profiles(id, username, full_name, avatar_url), "
            "attachments(*), reactions:message_reactions(*), receipts:message_receipts(*)"
        )
        .eq("conversation_id", conversation_id)
        .order("created_at", desc=True)
        .limit(limit)
    )
    if before:
        q = q.lt("created_at", before)

    rows = (q.execute()).data or []
    hidden_res = (
        client.table("message_hidden_for")
        .select("message_id")
        .eq("user_id", user.id)
        .execute()
    )
    hidden_ids = {row["message_id"] for row in (hidden_res.data or [])}
    visible = [m for m in reversed(rows) if m["id"] not in hidden_ids]

    for msg in visible:
        for att in msg.get("attachments") or []:
            storage_path = att.get("storage_path")
            if storage_path and not att.get("public_url"):
                try:
                    signed = client.storage.from_("chat-attachments").create_signed_url(
                        storage_path, 86400
                    )
                    if isinstance(signed, dict):
                        att["public_url"] = signed.get("signedURL") or signed.get("signedUrl")
                except Exception:
                    att["public_url"] = None

    return {"messages": visible}


@messages_router.get("/conversation/{conversation_id}/search")
async def search_messages(
    conversation_id: str,
    q: str = Query(default=""),
    user: Any = Depends(require_auth),
) -> dict[str, Any]:
    assert_conversation_member(conversation_id, user.id)
    term = q.strip()
    if not term:
        return {"messages": []}
    res = (
        get_supabase_admin()
        .table("messages")
        .select("*, sender:profiles(id, username, full_name, avatar_url)")
        .eq("conversation_id", conversation_id)
        .is_("deleted_at", "null")
        .ilike("content", f"%{term}%")
        .order("created_at", desc=True)
        .limit(30)
        .execute()
    )
    return {"messages": list(reversed(res.data or []))}


@messages_router.post("/conversation/{conversation_id}", status_code=201)
async def send_message(
    conversation_id: str,
    body: SendMessageRequest,
    user: Any = Depends(require_auth),
) -> dict[str, Any]:
    msg = create_message_record(
        conversation_id=conversation_id,
        sender_id=user.id,
        content=body.content,
        message_type=body.message_type,
        reply_to_id=str(body.reply_to_id) if body.reply_to_id else None,
        forwarded_from_id=str(body.forwarded_from_id) if body.forwarded_from_id else None,
        client_message_id=body.client_message_id,
    )
    return {"message": msg}


@messages_router.post("/conversation/{conversation_id}/attachment", status_code=201)
async def upload_attachment(
    conversation_id: str,
    file: UploadFile = File(...),
    content: str = Form(default=""),
    reply_to_id: str | None = Form(default=None),
    client_message_id: str | None = Form(default=None),
    user: Any = Depends(require_auth),
) -> dict[str, Any]:
    assert_conversation_member(conversation_id, user.id)
    settings = get_settings()
    max_bytes = settings.MAX_UPLOAD_SIZE_MB * 1024 * 1024
    raw = await file.read()

    ok, reason = validate_uploaded_file(
        file.filename or "file",
        file.content_type or "",
        len(raw),
        max_bytes,
    )
    if not ok:
        raise HTTPException(status_code=400, detail=reason or "Invalid file")

    safe_name = re.sub(r"[^a-zA-Z0-9._-]", "_", file.filename or "file")
    clean_mime = (file.content_type or "application/octet-stream").split(";")[0].strip()
    storage_path = f"{conversation_id}/{user.id}/{int(time.time() * 1000)}-{safe_name}"
    client = get_supabase_admin()
    client.storage.from_("chat-attachments").upload(
        storage_path, raw, {"content-type": clean_mime}
    )
    signed = client.storage.from_("chat-attachments").create_signed_url(storage_path, 86400)

    is_image = clean_mime.startswith("image/")
    msg = create_message_record(
        conversation_id=conversation_id,
        sender_id=user.id,
        content=content or (file.filename or "Attachment"),
        message_type="image" if is_image else "file",
        reply_to_id=reply_to_id,
        client_message_id=client_message_id,
    )
    att = (
        client.table("attachments")
        .insert(
            {
                "message_id": msg["id"],
                "storage_path": storage_path,
                "file_name": file.filename or safe_name,
                "file_type": clean_mime,
                "file_size": len(raw),
            }
        )
        .select("*")
        .single()
        .execute()
    ).data
    att["public_url"] = (
        (signed.get("signedURL") or signed.get("signedUrl"))
        if isinstance(signed, dict)
        else None
    )
    msg["attachments"] = [att]
    return {"message": msg}


@messages_router.patch("/{message_id}")
async def edit_message(
    message_id: str,
    body: EditMessageRequest,
    user: Any = Depends(require_auth),
) -> dict[str, Any]:
    client = get_supabase_admin()
    existing = (
        client.table("messages").select("id, sender_id").eq("id", message_id).single().execute()
    ).data
    if not existing:
        raise HTTPException(status_code=404, detail="Message not found")
    if existing["sender_id"] != user.id:
        raise HTTPException(status_code=403, detail="You can only edit your own messages")

    updated = (
        client.table("messages")
        .update({"content": sanitize_text(body.content)})
        .eq("id", message_id)
        .select("*")
        .single()
        .execute()
    ).data
    return {"message": updated}


@messages_router.delete("/{message_id}")
async def delete_message(
    message_id: str,
    scope: str = Query(default="everyone"),
    user: Any = Depends(require_auth),
) -> dict[str, Any]:
    client = get_supabase_admin()
    existing = (
        client.table("messages")
        .select("id, sender_id, conversation_id")
        .eq("id", message_id)
        .single()
        .execute()
    ).data
    if not existing:
        raise HTTPException(status_code=404, detail="Message not found")
    assert_conversation_member(existing["conversation_id"], user.id)

    if scope == "self":
        client.table("message_hidden_for").upsert(
            {"message_id": message_id, "user_id": user.id},
            on_conflict="message_id,user_id",
        ).execute()
        return {"deleted": True, "scope": "self"}

    if existing["sender_id"] != user.id:
        raise HTTPException(
            status_code=403, detail="Only the sender can delete a message for everyone"
        )

    client.table("messages").update(
        {"deleted_at": datetime.now(UTC).isoformat(), "content": ""}
    ).eq("id", message_id).execute()
    return {"deleted": True, "scope": "everyone"}


@messages_router.post("/{message_id}/reactions")
async def toggle_reaction(
    message_id: str,
    body: ReactionRequest,
    user: Any = Depends(require_auth),
) -> dict[str, str]:
    client = get_supabase_admin()
    msg = (
        client.table("messages").select("conversation_id").eq("id", message_id).single().execute()
    ).data
    if not msg:
        raise HTTPException(status_code=404, detail="Message not found")
    assert_conversation_member(msg["conversation_id"], user.id)

    existing = (
        client.table("message_reactions")
        .select("id")
        .eq("message_id", message_id)
        .eq("user_id", user.id)
        .eq("emoji", body.emoji)
        .maybe_single()
        .execute()
    )
    if existing and existing.data:
        client.table("message_reactions").delete().eq("id", existing.data["id"]).execute()
        return {"toggled": "removed"}

    client.table("message_reactions").insert(
        {"message_id": message_id, "user_id": user.id, "emoji": body.emoji}
    ).execute()
    return {"toggled": "added"}


@messages_router.post("/conversation/{conversation_id}/read")
async def mark_conversation_read(
    conversation_id: str,
    user: Any = Depends(require_auth),
) -> dict[str, int]:
    assert_conversation_member(conversation_id, user.id)
    client = get_supabase_admin()
    msgs = (
        client.table("messages")
        .select("id")
        .eq("conversation_id", conversation_id)
        .neq("sender_id", user.id)
        .order("created_at", desc=True)
        .limit(50)
        .execute()
    ).data or []

    if msgs:
        now = datetime.now(UTC).isoformat()
        rows = [
            {
                "message_id": m["id"],
                "user_id": user.id,
                "delivered_at": now,
                "read_at": now,
            }
            for m in msgs
        ]
        client.table("message_receipts").upsert(rows, on_conflict="message_id,user_id").execute()

    return {"markedRead": len(msgs)}


# ---------------- Contacts ----------------


@contacts_router.get("")
@contacts_router.get("/")
async def list_contacts(user: Any = Depends(require_auth)) -> dict[str, Any]:
    res = (
        get_supabase_admin()
        .table("user_contacts")
        .select(
            "*, matched_profile:profiles!user_contacts_matched_user_id_fkey("
            "id, username, full_name, avatar_url, phone, bio)"
        )
        .eq("owner_id", user.id)
        .order("contact_name")
        .limit(500)
        .execute()
    )
    return {"contacts": res.data or []}


@contacts_router.post("/sync", status_code=201)
async def sync_contacts(
    body: SyncContactsRequest,
    user: Any = Depends(require_auth),
) -> dict[str, Any]:
    client = get_supabase_admin()
    rows: list[dict[str, Any]] = []

    for item in body.contacts:
        clean_name = sanitize_text(item.name)
        clean_phone = re.sub(r"[^0-9+]", "", item.phone.strip())
        clean_email = item.email.strip().lower()
        matched_id: str | None = None

        if clean_email:
            prof = (
                client.table("profiles")
                .select("id")
                .eq("email", clean_email)
                .neq("id", user.id)
                .maybe_single()
                .execute()
            )
            if prof and prof.data:
                matched_id = prof.data["id"]

        if not matched_id and clean_phone:
            prof = (
                client.table("profiles")
                .select("id")
                .ilike("phone", f"%{clean_phone[-10:]}%")
                .neq("id", user.id)
                .limit(1)
                .maybe_single()
                .execute()
            )
            if prof and prof.data:
                matched_id = prof.data["id"]

        rows.append(
            {
                "owner_id": user.id,
                "contact_name": clean_name,
                "phone_number": clean_phone,
                "email": clean_email,
                "matched_user_id": matched_id,
            }
        )

    if rows:
        client.table("user_contacts").upsert(
            rows, on_conflict="owner_id,contact_name,phone_number"
        ).execute()

    record_audit_log(
        "contacts.synced",
        "user_contacts",
        actor_id=user.id,
        metadata={"count": len(rows)},
    )
    return {"synced": len(rows)}


@contacts_router.get("/search")
async def search_contacts_and_users(
    q: str = Query(default=""),
    user: Any = Depends(require_auth),
) -> dict[str, Any]:
    term = q.strip()
    if not term:
        return {"contacts": [], "users": []}

    client = get_supabase_admin()
    contacts_res = (
        client.table("user_contacts")
        .select(
            "*, matched_profile:profiles!user_contacts_matched_user_id_fkey("
            "id, username, full_name, avatar_url, phone, bio)"
        )
        .eq("owner_id", user.id)
        .or_(
            f"contact_name.ilike.%{term}%,phone_number.ilike.%{term}%,email.ilike.%{term}%"
        )
        .limit(25)
        .execute()
    )
    users_res = (
        client.table("profiles")
        .select("id, username, full_name, avatar_url, phone, bio")
        .neq("id", user.id)
        .or_(
            f"username.ilike.%{term}%,full_name.ilike.%{term}%,phone.ilike.%{term}%"
        )
        .limit(20)
        .execute()
    )
    return {
        "contacts": contacts_res.data or [],
        "users": users_res.data or [],
    }


@contacts_router.post("/{contact_id}/chat", status_code=201)
async def start_chat_with_contact(
    contact_id: str,
    user: Any = Depends(require_auth),
) -> dict[str, Any]:
    client = get_supabase_admin()
    contact_res = (
        client.table("user_contacts")
        .select("*")
        .eq("id", contact_id)
        .eq("owner_id", user.id)
        .maybe_single()
        .execute()
    )
    if not contact_res or not contact_res.data:
        raise HTTPException(status_code=404, detail="Contact not found")

    contact = contact_res.data
    target_user_id = contact.get("matched_user_id")

    if not target_user_id and contact.get("email"):
        prof = (
            client.table("profiles")
            .select("id")
            .eq("email", contact["email"])
            .neq("id", user.id)
            .maybe_single()
            .execute()
        )
        if prof and prof.data:
            target_user_id = prof.data["id"]

    if not target_user_id and contact.get("phone_number"):
        prof = (
            client.table("profiles")
            .select("id")
            .ilike("phone", f"%{contact['phone_number'][-10:]}%")
            .neq("id", user.id)
            .limit(1)
            .maybe_single()
            .execute()
        )
        if prof and prof.data:
            target_user_id = prof.data["id"]

    if not target_user_id:
        short_id = re.sub(r"[^a-z0-9]", "", contact_id.lower())[:10]
        base_name = re.sub(r"[^a-z0-9_]", "", contact["contact_name"].lower())[:12]
        username = f"{base_name}_{short_id}" if len(base_name) >= 2 else f"contact_{short_id}"
        email = contact.get("email") or f"contact_{short_id}@chatsphere.local"
        created_prof = (
            client.table("profiles")
            .insert(
                {
                    "username": username[:24],
                    "full_name": contact["contact_name"],
                    "email": email,
                    "phone": contact.get("phone_number") or None,
                }
            )
            .select("id")
            .single()
            .execute()
        )
        target_user_id = created_prof.data["id"]

    if target_user_id != contact.get("matched_user_id"):
        client.table("user_contacts").update({"matched_user_id": target_user_id}).eq(
            "id", contact_id
        ).execute()

    conv = create_or_get_conversation(
        creator_id=user.id,
        conversation_type="direct",
        member_ids=[target_user_id],
    )
    return {"conversation": conv}
