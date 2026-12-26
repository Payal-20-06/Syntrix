import asyncio
import logging

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.security import get_current_user
from app.core.vector_store import (
    VectorStoreError,
    delete_user_memory,
    search_user_memories,
    store_user_memory,
)
from app.db.models import ChatSession, User
from app.db.session import get_session
from app.schemas.memory import (
    MemoryItemResponse,
    MemorySearchRequest,
    MemorySearchResponse,
    MemoryStatusResponse,
    MemoryStoreRequest,
)

router = APIRouter(prefix="/memory", tags=["memory"])
logger = logging.getLogger(__name__)


async def _validate_optional_session_ownership(
    session: AsyncSession,
    session_id: str | None,
    user_id: int,
) -> str | None:
    if not session_id or not session_id.strip():
        return None
    clean_sid = session_id.strip()
    existing = await session.scalar(select(ChatSession).where(ChatSession.id == clean_sid))
    if existing is not None and existing.user_id != user_id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Chat session not found")
    return clean_sid


@router.get("/status", response_model=MemoryStatusResponse)
async def get_memory_status(
    current_user: User = Depends(get_current_user),
) -> MemoryStatusResponse:
    """Report active vector memory backend (Pinecone cloud vs local fallback)."""
    _ = current_user
    return MemoryStatusResponse(
        active_backend=settings.active_vector_backend,
        pinecone_configured=settings.is_pinecone_configured,
        pinecone_index_name=settings.PINECONE_INDEX_NAME,
        pinecone_namespace=settings.PINECONE_NAMESPACE,
        embed_model=(
            settings.PINECONE_EMBED_MODEL
            if settings.active_vector_backend == "pinecone"
            else "chroma-default-onnx"
        ),
    )


@router.post("", response_model=MemoryItemResponse, status_code=status.HTTP_201_CREATED)
async def create_memory(
    payload: MemoryStoreRequest,
    session: AsyncSession = Depends(get_session),
    current_user: User = Depends(get_current_user),
) -> MemoryItemResponse:
    """Store a semantic research memory snippet in Pinecone (or local fallback when unconfigured)."""
    clean_sid = await _validate_optional_session_ownership(
        session, payload.session_id, current_user.id
    )

    if settings.VECTOR_STORE_BACKEND.strip().lower() == "pinecone" and not settings.is_pinecone_configured:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Pinecone memory storage is selected but PINECONE_API_KEY is not configured.",
        )

    try:
        stored = await asyncio.to_thread(
            store_user_memory,
            current_user.id,
            payload.content,
            payload.title,
            clean_sid,
            payload.tags,
            payload.source_url,
        )
    except VectorStoreError:
        logger.exception("Vector memory store failed for user_id=%s", current_user.id)
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Vector memory storage is temporarily unavailable.",
        ) from None
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(exc)) from exc
    except Exception:
        logger.exception("Unexpected error storing research memory for user_id=%s", current_user.id)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to store research memory.",
        ) from None

    return MemoryItemResponse(**stored)


@router.post("/search", response_model=MemorySearchResponse)
async def search_memory(
    payload: MemorySearchRequest,
    session: AsyncSession = Depends(get_session),
    current_user: User = Depends(get_current_user),
) -> MemorySearchResponse:
    """Search the authenticated user's stored semantic memories in Pinecone (or local fallback)."""
    clean_sid = await _validate_optional_session_ownership(
        session, payload.session_id, current_user.id
    )

    if settings.VECTOR_STORE_BACKEND.strip().lower() == "pinecone" and not settings.is_pinecone_configured:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Pinecone memory search is selected but PINECONE_API_KEY is not configured.",
        )

    try:
        matches = await asyncio.to_thread(
            search_user_memories,
            current_user.id,
            payload.query,
            payload.top_k,
            clean_sid,
        )
    except VectorStoreError:
        logger.exception("Vector memory search failed for user_id=%s", current_user.id)
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Vector memory search is temporarily unavailable.",
        ) from None
    except Exception:
        logger.exception("Unexpected error searching research memory for user_id=%s", current_user.id)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to search research memory.",
        ) from None

    items = [MemoryItemResponse(**m) for m in matches]
    return MemorySearchResponse(
        query=payload.query,
        backend=settings.active_vector_backend,
        pinecone_configured=settings.is_pinecone_configured,
        result_count=len(items),
        results=items,
    )


@router.delete("/{memory_id}", status_code=status.HTTP_204_NO_CONTENT)
async def remove_memory(
    memory_id: str,
    current_user: User = Depends(get_current_user),
) -> None:
    """Delete a stored semantic memory entry owned by the authenticated user."""
    try:
        deleted = await asyncio.to_thread(delete_user_memory, current_user.id, memory_id)
    except VectorStoreError:
        logger.exception("Vector memory deletion failed for user_id=%s memory_id=%s", current_user.id, memory_id)
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Vector memory service is temporarily unavailable.",
        ) from None
    except Exception:
        logger.exception("Unexpected error deleting research memory for user_id=%s", current_user.id)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to delete research memory.",
        ) from None

    if not deleted:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Memory entry not found")
    return None
