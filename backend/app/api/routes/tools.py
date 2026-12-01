import asyncio
import logging

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.agent.nodes import assign_source_ids
from app.agent.tools import (
    SearchProviderError,
    search_arxiv,
    search_duckduckgo,
    search_tavily,
    search_uploaded_papers,
)
from app.core.security import get_optional_user
from app.db.models import ChatSession, User
from app.db.session import get_session
from app.schemas.research import (
    SUPPORTED_TOOLS,
    ResearchSource,
    ToolExecuteRequest,
    ToolExecuteResponse,
)

router = APIRouter(prefix="/tools", tags=["tools"])
logger = logging.getLogger(__name__)


def _to_sources(raw: list[dict], tool: str) -> list[dict]:
    """Attach provider tag and extract pdf_page, then stamp sequential source IDs."""
    import re
    for item in raw:
        item.setdefault("provider", tool)
        if tool == "pdf" and not item.get("pdf_page"):
            url = item.get("url") or ""
            page_match = re.search(r"#page=(\d+)", url)
            if page_match:
                item["pdf_page"] = int(page_match.group(1))
    return assign_source_ids(raw)


@router.post("/execute", response_model=ToolExecuteResponse)
async def execute_tool(
    request: ToolExecuteRequest,
    session: AsyncSession = Depends(get_session),
    current_user: User | None = Depends(get_optional_user),
) -> ToolExecuteResponse:
    """
    Invoke a single search tool directly.

    Supported tools:
    - ``arxiv``      — academic preprint search
    - ``tavily``     — web search via Tavily API
    - ``duckduckgo`` — web search fallback
    - ``pdf``        — search PDFs indexed for a session (requires auth + session_id ownership)
    """
    tool = request.tool.lower().strip()
    if tool not in SUPPORTED_TOOLS:
        raise HTTPException(
            status_code=400,
            detail=f"Unknown tool '{tool}'. Supported: {sorted(SUPPORTED_TOOLS)}",
        )

    session_id = (request.session_id or "").strip()
    if tool == "pdf":
        if not session_id:
            raise HTTPException(
                status_code=422,
                detail="session_id is required when using the 'pdf' tool.",
            )
        if current_user is None:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Authentication is required to search uploaded PDFs.",
                headers={"WWW-Authenticate": "Bearer"},
            )
        owned_chat = await session.scalar(
            select(ChatSession).where(
                ChatSession.id == session_id,
                ChatSession.user_id == current_user.id,
            )
        )
        if owned_chat is None:
            raise HTTPException(status_code=404, detail="Chat session not found")

    query = request.query.strip()

    try:
        if tool == "arxiv":
            raw = await asyncio.to_thread(search_arxiv, query, request.max_results)
        elif tool == "tavily":
            raw = await asyncio.to_thread(search_tavily, query, request.max_results)
        elif tool == "duckduckgo":
            raw = await asyncio.to_thread(search_duckduckgo, query, request.max_results)
        else:  # pdf
            raw = await asyncio.to_thread(
                search_uploaded_papers.invoke,
                {"query": query, "session_id": session_id, "top_k": request.max_results},
            )
    except SearchProviderError:
        logger.exception("Search provider error for tool=%s query=%r", tool, query)
        raise HTTPException(
            status_code=502,
            detail=f"Search provider '{tool}' is temporarily unavailable.",
        ) from None
    except Exception:
        logger.exception("Unexpected error for tool=%s query=%r", tool, query)
        raise HTTPException(
            status_code=502,
            detail=f"Search tool '{tool}' failed to execute.",
        ) from None

    stamped = _to_sources(raw or [], tool)
    results = [ResearchSource(**src) for src in stamped]

    return ToolExecuteResponse(
        tool=tool,
        query=query,
        results=results,
        result_count=len(results),
    )
