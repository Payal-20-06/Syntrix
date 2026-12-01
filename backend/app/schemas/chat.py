from datetime import datetime
from typing import Literal
from pydantic import BaseModel, ConfigDict, Field


class ChatSource(BaseModel):
    title: str
    url: str | None = None
    snippet: str | None = None


class MessageItem(BaseModel):
    id: int | None = None
    role: Literal["user", "assistant"]
    content: str
    sources: list[ChatSource] | None = None
    key_findings: list[str] | None = None
    created_at: datetime | None = None

    model_config = ConfigDict(from_attributes=True)


class ChatSessionCreate(BaseModel):
    title: str = Field(..., min_length=1, max_length=255)
    session_id: str | None = Field(default=None, max_length=64)


class ChatSessionSummary(BaseModel):
    id: str
    title: str
    created_at: datetime
    updated_at: datetime
    message_count: int = 0

    model_config = ConfigDict(from_attributes=True)


class ChatSessionDetail(BaseModel):
    id: str
    title: str
    created_at: datetime
    updated_at: datetime
    messages: list[MessageItem] = []

    model_config = ConfigDict(from_attributes=True)