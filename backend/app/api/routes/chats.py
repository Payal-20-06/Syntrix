import asyncio
import logging
from uuid import uuid4
from fastapi import APIRouter, HTTPException, Depends, Query, status
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, desc, func
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import selectinload

from app.agent.tools import delete_session_pdf_chunks
from app.core.security import get_current_user
from app.db.models import ChatSession, ChatMessage, User
from app.db.session import get_session
from app.schemas.chat import (
    ChatSessionCreate,
    ChatSessionSummary,
    ChatSessionDetail,
    MessageItem,
)

router = APIRouter(prefix="/chats", tags=["chats"])
logger = logging.getLogger(__name__)


@router.get("", response_model=list[ChatSessionSummary])
async def list_chats(
    limit: int = Query(default=50, ge=1, le=100),
    session: AsyncSession = Depends(get_session),
    current_user: User = Depends(get_current_user),
) -> list[ChatSessionSummary]:
    """Retrieve saved chat sessions belonging to the authenticated user."""
    try:
        stmt = (
            select(
                ChatSession,
                func.count(ChatMessage.id).label("message_count"),
            )
            .outerjoin(ChatMessage, ChatMessage.session_id == ChatSession.id)
            .where(ChatSession.user_id == current_user.id)
            .group_by(ChatSession.id)
            .order_by(desc(ChatSession.updated_at))
            .limit(limit)
        )
        res = await session.execute(stmt)
        rows = res.all()

        return [
            ChatSessionSummary(
                id=chat.id,
                title=chat.title,
                created_at=chat.created_at,
                updated_at=chat.updated_at,
                message_count=count,
            )
            for chat, count in rows
        ]
    except Exception:
        logger.exception("Failed to load chat sessions for user_id=%s", current_user.id)
        raise HTTPException(status_code=500, detail="Failed to load chat sessions.") from None


@router.post("", response_model=ChatSessionSummary, status_code=status.HTTP_201_CREATED)
async def create_chat_session(
    payload: ChatSessionCreate,
    session: AsyncSession = Depends(get_session),
    current_user: User = Depends(get_current_user),
) -> ChatSessionSummary:
    """Create a new research chat session owned by the authenticated user."""
    session_id = payload.session_id or f"sess_{uuid4().hex[:12]}"
    new_chat = ChatSession(
        id=session_id,
        user_id=current_user.id,
        title=payload.title,
    )
    try:
        session.add(new_chat)
        await session.commit()
        await session.refresh(new_chat)
        return ChatSessionSummary(
            id=new_chat.id,
            title=new_chat.title,
            created_at=new_chat.created_at,
            updated_at=new_chat.updated_at,
            message_count=0,
        )
    except IntegrityError:
        await session.rollback()
        raise HTTPException(status_code=409, detail="Chat session ID already exists.") from None
    except Exception:
        await session.rollback()
        logger.exception("Failed to create chat session for user_id=%s", current_user.id)
        raise HTTPException(status_code=500, detail="Failed to create chat session.") from None


@router.get("/{session_id}", response_model=ChatSessionDetail)
async def get_chat_session(
    session_id: str,
    session: AsyncSession = Depends(get_session),
    current_user: User = Depends(get_current_user),
) -> ChatSessionDetail:
    """Retrieve message history for a chat session owned by the authenticated user."""
    try:
        stmt = (
            select(ChatSession)
            .options(selectinload(ChatSession.messages))
            .where(ChatSession.id == session_id, ChatSession.user_id == current_user.id)
        )
        res = await session.execute(stmt)
        chat = res.scalar_one_or_none()

        if not chat:
            raise HTTPException(status_code=404, detail="Chat session not found")

        ordered_messages = sorted(chat.messages, key=lambda m: m.id)
        messages = [
            MessageItem(
                id=m.id,
                role=m.role,
                content=m.content,
                sources=m.sources,
                key_findings=m.key_findings,
                created_at=m.created_at,
            )
            for m in ordered_messages
        ]

        return ChatSessionDetail(
            id=chat.id,
            title=chat.title,
            created_at=chat.created_at,
            updated_at=chat.updated_at,
            messages=messages,
        )
    except HTTPException:
        raise
    except Exception:
        logger.exception("Error loading chat session_id=%s", session_id)
        raise HTTPException(status_code=500, detail="Failed to load chat session.") from None


@router.delete("/{session_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_chat_session(
    session_id: str,
    session: AsyncSession = Depends(get_session),
    current_user: User = Depends(get_current_user),
):
    """Delete a chat session owned by the authenticated user and clean up its indexed vectors."""
    try:
        stmt = select(ChatSession).where(
            ChatSession.id == session_id, ChatSession.user_id == current_user.id
        )
        res = await session.execute(stmt)
        chat = res.scalar_one_or_none()
        if not chat:
            raise HTTPException(status_code=404, detail="Chat session not found")

        try:
            await asyncio.to_thread(delete_session_pdf_chunks, session_id)
        except Exception:
            logger.exception("Failed to clean up Chroma chunks for session_id=%s", session_id)
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Could not remove the session's indexed documents. The chat was not deleted.",
            ) from None

        await session.delete(chat)
        await session.commit()
    except HTTPException:
        raise
    except Exception:
        await session.rollback()
        logger.exception("Failed to delete chat session_id=%s", session_id)
        raise HTTPException(status_code=500, detail="Failed to delete chat session.") from None

    return None