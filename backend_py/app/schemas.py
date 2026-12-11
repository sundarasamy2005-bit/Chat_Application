from typing import Literal
from uuid import UUID

from pydantic import BaseModel, Field


class UpdateProfileRequest(BaseModel):
    full_name: str | None = Field(default=None, min_length=1, max_length=100)
    bio: str | None = Field(default=None, max_length=300)
    phone: str | None = Field(default=None, max_length=30)
    username: str | None = Field(default=None, pattern=r"^[a-z0-9_]{3,24}$")


class ContactItem(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    phone: str = Field(default="", max_length=40)
    email: str = Field(default="", max_length=160)


class SyncContactsRequest(BaseModel):
    contacts: list[ContactItem] = Field(min_length=1, max_length=2000)


class SyncProfileRequest(BaseModel):
    username: str | None = Field(default=None, pattern=r"^[a-z0-9_]{3,24}$")
    full_name: str | None = Field(default=None, max_length=100)
    avatar_url: str | None = Field(default=None, max_length=500)


class CreateConversationRequest(BaseModel):
    conversation_type: Literal["direct", "group"]
    name: str | None = Field(default=None, min_length=1, max_length=80)
    memberIds: list[UUID] = Field(min_length=1, max_length=100)


class UpdateConversationRequest(BaseModel):
    name: str = Field(min_length=1, max_length=80)


class AddMemberRequest(BaseModel):
    userId: UUID
    role: Literal["admin", "member"] = "member"


class SendMessageRequest(BaseModel):
    content: str = Field(min_length=1, max_length=4000)
    message_type: Literal["text", "image", "file", "system"] = "text"
    reply_to_id: UUID | None = None
    forwarded_from_id: UUID | None = None
    client_message_id: str | None = Field(default=None, max_length=120)


class EditMessageRequest(BaseModel):
    content: str = Field(min_length=1, max_length=4000)


class ReactionRequest(BaseModel):
    emoji: str = Field(min_length=1, max_length=16)


class ReportUserRequest(BaseModel):
    reason: str = Field(min_length=3, max_length=500)
