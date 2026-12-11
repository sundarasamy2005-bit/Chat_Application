import logging
from datetime import UTC, datetime
from typing import Any

import socketio

from app.config import get_settings
from app.firebase_auth import verify_firebase_token
from app.services import assert_conversation_member, create_message_record
from app.supabase_client import get_supabase_admin

logger = logging.getLogger("chatsphere.sockets")


def create_socketio_server() -> socketio.AsyncServer:
    settings = get_settings()
    client_manager = None
    if settings.REDIS_URL:
        try:
            client_manager = socketio.AsyncRedisManager(settings.REDIS_URL)
            logger.info("python-socketio AsyncRedisManager configured")
        except Exception as exc:
            logger.warning("Redis manager unavailable, using in-memory mode: %s", exc)

    sio = socketio.AsyncServer(
        async_mode="asgi",
        cors_allowed_origins=settings.cors_origin_list,
        client_manager=client_manager,
        ping_interval=25,
        ping_timeout=20,
    )

    online_counts: dict[str, int] = {}

    @sio.event
    async def connect(sid: str, environ: dict[str, Any], auth: dict[str, Any] | None) -> bool:
        token = (auth or {}).get("token")
        if not token:
            auth_header = environ.get("HTTP_AUTHORIZATION", "")
            if auth_header.lower().startswith("bearer "):
                token = auth_header[7:].strip()

        if not token:
            raise socketio.exceptions.ConnectionRefusedError("Unauthorized: missing access token")

        user = verify_firebase_token(token)
        if not user:
            raise socketio.exceptions.ConnectionRefusedError(
                "Unauthorized: invalid Firebase access token"
            )

        username = user.email or "user"
        try:
            prof = (
                get_supabase_admin()
                .table("profiles")
                .select("username")
                .eq("id", user.id)
                .maybe_single()
                .execute()
            )
            if prof and prof.data and prof.data.get("username"):
                username = prof.data["username"]
        except Exception:
            pass

        await sio.save_session(sid, {"userId": user.id, "username": username})
        await sio.enter_room(sid, f"user:{user.id}")

        online_counts[user.id] = online_counts.get(user.id, 0) + 1
        await sio.emit("presence:list", list(online_counts.keys()), to=sid)
        if online_counts[user.id] == 1:
            await sio.emit("presence:online", {"userId": user.id})
        return True

    @sio.event
    async def disconnect(sid: str) -> None:
        session = await sio.get_session(sid)
        if not session:
            return
        user_id = session["userId"]
        next_count = online_counts.get(user_id, 1) - 1
        if next_count <= 0:
            online_counts.pop(user_id, None)
            now = datetime.now(UTC).isoformat()
            try:
                get_supabase_admin().table("profiles").update({"last_seen_at": now}).eq(
                    "id", user_id
                ).execute()
            except Exception:
                pass
            await sio.emit("presence:offline", {"userId": user_id, "last_seen_at": now})
        else:
            online_counts[user_id] = next_count

    @sio.on("conversation:join")
    async def join_conversation(sid: str, data: dict[str, Any]) -> None:
        session = await sio.get_session(sid)
        conversation_id = (data or {}).get("conversationId")
        if not conversation_id:
            return
        try:
            assert_conversation_member(conversation_id, session["userId"])
            await sio.enter_room(sid, f"conv:{conversation_id}")
            await sio.emit(
                "conversation:user_joined",
                {
                    "conversationId": conversation_id,
                    "userId": session["userId"],
                    "username": session["username"],
                },
                room=f"conv:{conversation_id}",
                skip_sid=sid,
            )
        except Exception as exc:
            await sio.emit("error:message", {"message": str(exc)}, to=sid)

    @sio.on("conversation:leave")
    async def leave_conversation(sid: str, data: dict[str, Any]) -> None:
        session = await sio.get_session(sid)
        conversation_id = (data or {}).get("conversationId")
        if not conversation_id:
            return
        await sio.leave_room(sid, f"conv:{conversation_id}")
        await sio.emit(
            "conversation:user_left",
            {
                "conversationId": conversation_id,
                "userId": session["userId"],
                "username": session["username"],
            },
            room=f"conv:{conversation_id}",
            skip_sid=sid,
        )

    @sio.on("message:send")
    async def handle_send_message(sid: str, data: dict[str, Any]) -> dict[str, Any]:
        session = await sio.get_session(sid)
        conversation_id = (data or {}).get("conversationId")
        content = ((data or {}).get("content") or "").strip()
        if not conversation_id or not content:
            return {"ok": False, "error": "Invalid message payload"}

        try:
            msg = create_message_record(
                conversation_id=conversation_id,
                sender_id=session["userId"],
                content=content,
                reply_to_id=(data or {}).get("replyToId"),
                client_message_id=(data or {}).get("clientMessageId"),
            )
            await sio.emit("message:new", msg, room=f"conv:{conversation_id}")
            return {"ok": True, "message": msg}
        except Exception as exc:
            await sio.emit("error:message", {"message": str(exc)}, to=sid)
            return {"ok": False, "error": str(exc)}

    @sio.on("typing:start")
    async def handle_typing_start(sid: str, data: dict[str, Any]) -> None:
        session = await sio.get_session(sid)
        conversation_id = (data or {}).get("conversationId")
        if conversation_id:
            await sio.emit(
                "typing:start",
                {
                    "conversationId": conversation_id,
                    "userId": session["userId"],
                    "username": session["username"],
                },
                room=f"conv:{conversation_id}",
                skip_sid=sid,
            )

    @sio.on("typing:stop")
    async def handle_typing_stop(sid: str, data: dict[str, Any]) -> None:
        session = await sio.get_session(sid)
        conversation_id = (data or {}).get("conversationId")
        if conversation_id:
            await sio.emit(
                "typing:stop",
                {
                    "conversationId": conversation_id,
                    "userId": session["userId"],
                    "username": session["username"],
                },
                room=f"conv:{conversation_id}",
                skip_sid=sid,
            )

    @sio.on("receipt:read")
    async def handle_receipt_read(sid: str, data: dict[str, Any]) -> None:
        session = await sio.get_session(sid)
        message_id = (data or {}).get("messageId")
        conversation_id = (data or {}).get("conversationId")
        if not message_id or not conversation_id:
            return
        now = datetime.now(UTC).isoformat()
        try:
            get_supabase_admin().table("message_receipts").upsert(
                {
                    "message_id": message_id,
                    "user_id": session["userId"],
                    "delivered_at": now,
                    "read_at": now,
                },
                on_conflict="message_id,user_id",
            ).execute()
            await sio.emit(
                "receipt:updated",
                {"messageId": message_id, "userId": session["userId"], "read_at": now},
                room=f"conv:{conversation_id}",
            )
        except Exception:
            pass

    return sio
