from typing import Any

from fastapi import HTTPException, status

from app.security import sanitize_text
from app.supabase_client import get_supabase_admin


def assert_conversation_member(conversation_id: str, user_id: str) -> dict[str, Any]:
    client = get_supabase_admin()
    res = (
        client.table("conversation_members")
        .select("id, role")
        .eq("conversation_id", conversation_id)
        .eq("user_id", user_id)
        .maybe_single()
        .execute()
    )
    if not res or not res.data:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You are not a member of this conversation",
        )
    return res.data


def assert_conversation_admin(conversation_id: str, user_id: str) -> dict[str, Any]:
    member = assert_conversation_member(conversation_id, user_id)
    if member.get("role") != "admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Group administrator permissions required",
        )
    return member


def list_user_conversations(user_id: str) -> list[dict[str, Any]]:
    client = get_supabase_admin()
    mem_res = (
        client.table("conversation_members")
        .select("conversation_id")
        .eq("user_id", user_id)
        .execute()
    )
    conv_ids = [row["conversation_id"] for row in (mem_res.data or [])]
    if not conv_ids:
        return []

    try:
        convs_res = (
            client.table("conversations")
            .select(
                "*, members:conversation_members(id, conversation_id, user_id, role, joined_at, "
                "profile:profiles(id, username, full_name, avatar_url, bio, last_seen_at))"
            )
            .in_("id", conv_ids)
            .order("created_at", desc=True)
            .execute()
        )
    except Exception:
        convs_res = (
            client.table("conversations")
            .select(
                "*, members:conversation_members(id, conversation_id, user_id, role, joined_at, "
                "profile:profiles(id, username, full_name, avatar_url, bio))"
            )
            .in_("id", conv_ids)
            .order("created_at", desc=True)
            .execute()
        )
    conversations = convs_res.data or []
    for conv in conversations:
        last_res = (
            client.table("messages")
            .select("*")
            .eq("conversation_id", conv["id"])
            .order("created_at", desc=True)
            .limit(1)
            .maybe_single()
            .execute()
        )
        conv["last_message"] = last_res.data if last_res else None
        conv["unread_count"] = 0
    return conversations


def create_or_get_conversation(
    creator_id: str,
    conversation_type: str,
    member_ids: list[str],
    name: str | None = None,
) -> dict[str, Any]:
    client = get_supabase_admin()
    unique_members = list(dict.fromkeys([creator_id, *member_ids]))

    if conversation_type == "direct":
        if len(unique_members) != 2:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Direct conversation must have exactly 2 participants",
            )
        other_id = next(uid for uid in unique_members if uid != creator_id)
        block_res = (
            client.table("blocked_users")
            .select("id")
            .or_(
                f"and(blocker_id.eq.{creator_id},blocked_id.eq.{other_id}),"
                f"and(blocker_id.eq.{other_id},blocked_id.eq.{creator_id})"
            )
            .maybe_single()
            .execute()
        )
        if block_res and block_res.data:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Cannot start a conversation with a blocked user",
            )

        my_convs = (
            client.table("conversation_members")
            .select("conversation_id")
            .eq("user_id", creator_id)
            .execute()
        )
        my_conv_ids = [row["conversation_id"] for row in (my_convs.data or [])]
        if my_conv_ids:
            existing = (
                client.table("conversation_members")
                .select("conversation_id, conversations!inner(id, conversation_type)")
                .eq("user_id", other_id)
                .in_("conversation_id", my_conv_ids)
                .eq("conversations.conversation_type", "direct")
                .limit(1)
                .maybe_single()
                .execute()
            )
            if existing and existing.data:
                conv_res = (
                    client.table("conversations")
                    .select("*")
                    .eq("id", existing.data["conversation_id"])
                    .single()
                    .execute()
                )
                return conv_res.data

    created_res = (
        client.table("conversations")
        .insert(
            {
                "conversation_type": conversation_type,
                "name": (
                    sanitize_text(name or "New Group") if conversation_type == "group" else None
                ),
                "created_by": creator_id,
            }
        )
        .select("*")
        .single()
        .execute()
    )
    created = created_res.data
    member_rows = [
        {
            "conversation_id": created["id"],
            "user_id": uid,
            "role": "admin" if uid == creator_id else "member",
        }
        for uid in unique_members
    ]
    client.table("conversation_members").insert(member_rows).execute()
    return created


def create_message_record(
    conversation_id: str,
    sender_id: str,
    content: str,
    message_type: str = "text",
    reply_to_id: str | None = None,
    forwarded_from_id: str | None = None,
    client_message_id: str | None = None,
) -> dict[str, Any]:
    assert_conversation_member(conversation_id, sender_id)
    client = get_supabase_admin()
    clean_content = sanitize_text(content)

    select_cols = (
        "*, sender:profiles(id, username, full_name, avatar_url), "
        "attachments(*), reactions:message_reactions(*), receipts:message_receipts(*)"
    )

    if client_message_id:
        existing = (
            client.table("messages")
            .select(select_cols)
            .eq("conversation_id", conversation_id)
            .eq("sender_id", sender_id)
            .eq("client_message_id", client_message_id)
            .maybe_single()
            .execute()
        )
        if existing and existing.data:
            return existing.data

    inserted = (
        client.table("messages")
        .insert(
            {
                "conversation_id": conversation_id,
                "sender_id": sender_id,
                "content": clean_content,
                "message_type": message_type,
                "reply_to_id": reply_to_id,
                "forwarded_from_id": forwarded_from_id,
                "client_message_id": client_message_id,
            }
        )
        .select(select_cols)
        .single()
        .execute()
    )
    return inserted.data
