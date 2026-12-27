from datetime import datetime, timezone
from uuid import uuid4
import json
import asyncio
import logging
from typing import AsyncGenerator, Literal

from fastapi import APIRouter, HTTPException, BackgroundTasks, Depends, File, Form, Query, UploadFile, status
from fastapi.responses import StreamingResponse
from langchain_core.messages import HumanMessage, SystemMessage
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select

from app.agent.nodes import (
    _build_deep_think_prompt,
    _decompose_query,
    assign_source_ids,
    build_chat_history_messages,
    build_evidence_fallback,
    build_synthesis_prompt,
    deep_think_synthesize_node,
    get_cached_llm,
    is_conversational_followup,
    planner_node,
    reflect_node,
    research_node,
    synthesize_node,
    validate_citations,
)
from app.agent.prompts import get_system_prompt
from app.agent.graph import run_research
from app.agent.tools import (
    delete_pdf_document,
    index_pdf_document,
    session_has_pdf_documents,
)
from app.schemas.research import PdfUploadResponse, ResearchRequest, ResearchResponse
from app.core.config import settings
from app.core.guardrails import (
    check_input_rails_async,
    check_output_rails,
    sanitize_retrieved_sources,
)
from app.core.redis import get_cached_result, set_cached_result
from app.core.preprocessing import normalize_query, get_preprocessed_cache_key
from app.core.prefetcher import (
    background_prefetch_and_cache,
    get_fresh_prefetched_sources,
)
from app.core.security import get_current_user, get_optional_user, oauth2_scheme
from app.db.models import ChatSession, ChatMessage, ResearchTask, User
from app.db.session import AsyncSessionLocal, get_session

router = APIRouter(prefix="/research", tags=["research"])
MAX_PDF_BYTES = 20 * 1024 * 1024
logger = logging.getLogger(__name__)


# ---------------------------------------------------------------------------
# SSE helper: format a single Server-Sent Event frame
# ---------------------------------------------------------------------------
def _sse_event(event: str, data: str) -> str:
    """Format a properly framed SSE event, preserving multiline data."""
    normalized = data.replace("\r\n", "\n").replace("\r", "\n")
    data_lines = "\n".join(f"data: {line}" for line in normalized.split("\n"))
    return f"event: {event}\n{data_lines}\n\n"


async def persist_chat_exchange(
    session: AsyncSession,
    session_id: str,
    query: str,
    answer: str,
    sources: list | None,
    key_findings: list | None,
    user_id: int | None = None,
) -> None:
    """Persist user query and assistant synthesis to ChatSession & ChatMessage tables."""
    try:
        stmt = select(ChatSession).where(ChatSession.id == session_id)
        res = await session.execute(stmt)
        chat = res.scalar_one_or_none()
        now = datetime.now(timezone.utc)
        if not chat:
            title = query[:57] + "..." if len(query) > 60 else query
            chat = ChatSession(
                id=session_id,
                user_id=user_id,
                title=title,
                created_at=now,
                updated_at=now,
            )
            session.add(chat)
            await session.flush()
        elif chat.user_id is not None and chat.user_id != user_id:
            raise HTTPException(status_code=404, detail="Chat session not found")
        else:
            if user_id is not None and chat.user_id is None:
                chat.user_id = user_id
            chat.updated_at = now

        session.add(ChatMessage(session_id=session_id, role="user", content=query))
        session.add(
            ChatMessage(
                session_id=session_id,
                role="assistant",
                content=answer,
                sources=sources,
                key_findings=key_findings,
            )
        )
        await session.commit()
    except Exception:
        await session.rollback()
        raise


async def _check_session_access(
    session: AsyncSession,
    session_id: str,
    user_id: int | None,
) -> ChatSession | None:
    chat = await session.scalar(
        select(ChatSession).where(ChatSession.id == session_id)
    )

    if chat and chat.user_id != user_id:
        raise HTTPException(
            status_code=404,
            detail="Chat session not found",
        )

    return chat


async def _load_session_history(
    session: AsyncSession,
    session_id: str,
    limit: int = 10,
) -> list[dict[str, str]]:
    """Fetch the most recent messages for a session to support ChatGPT-style multi-turn memory."""
    if not session_id:
        return []
    try:
        rows = (
            await session.scalars(
                select(ChatMessage)
                .where(ChatMessage.session_id == session_id)
                .order_by(ChatMessage.id.desc())
                .limit(limit)
            )
        ).all()
        return [
            {"role": row.role, "content": row.content}
            for row in reversed(rows)
            if row.content
        ]
    except Exception:
        logger.debug("Could not load chat history for session=%s", session_id, exc_info=True)
        return []


async def _check_pdf_session_access(
    session: AsyncSession,
    session_id: str,
    current_user: User | None,
) -> None:
    """Require a persisted owner match whenever a request can retrieve PDF chunks."""
    try:
        has_documents = await asyncio.to_thread(
            session_has_pdf_documents, session_id
        )
    except Exception:
        logger.exception("Could not verify indexed PDF ownership for session=%s", session_id)
        raise HTTPException(
            status_code=503,
            detail="Unable to verify access to uploaded documents.",
        ) from None

    if not has_documents:
        return
    if current_user is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Sign in to research uploaded PDFs.",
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


def _save_session_pdf(
    session_id: str, filename: str, pages: list[dict[str, object]]
) -> int:
    return index_pdf_document(session_id, filename, pages)


@router.post("", response_model=ResearchResponse)
async def create_research(
    request: ResearchRequest,
    background_tasks: BackgroundTasks,
    session: AsyncSession = Depends(get_session),
    current_user: User | None = Depends(get_optional_user),
) -> ResearchResponse:
    raw_query = request.query.strip()
    if not raw_query:
        raise HTTPException(status_code=422, detail="A research query is required.")
    input_guard = await check_input_rails_async(raw_query)
    if not input_guard.allowed:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=input_guard.reason or "Query blocked by security guardrails.",
        )
    safe_raw_query = input_guard.sanitized_text or raw_query
    clean_query = normalize_query(safe_raw_query)
    session_id = (request.session_id or "").strip() or f"sess_{uuid4().hex[:12]}"
    reasoning_mode = request.reasoning_mode or "deep_think"
    uid = current_user.id if current_user else None
    await _check_session_access(session, session_id, uid)
    await _check_pdf_session_access(session, session_id, current_user)
    cache_key = get_preprocessed_cache_key(safe_raw_query, session_id, reasoning_mode)

    # 1. High-Performance Redis Cache Check (<5ms)
    cached_result = get_cached_result(cache_key)
    if cached_result:
        cached_answer = cached_result.get("answer", "")
        cached_sources = assign_source_ids(cached_result.get("sources") or [])
        cached_findings = cached_result.get("key_findings") or []
        citation_error = validate_citations(cached_answer, cached_sources)
        if citation_error:
            logger.warning("Cache-hit citation validation failed: %s", citation_error)
            cached_answer = build_evidence_fallback(clean_query, cached_sources)
        await persist_chat_exchange(
            session=session,
            session_id=session_id,
            query=raw_query,
            answer=cached_answer,
            sources=cached_sources,
            key_findings=cached_findings,
            user_id=uid,
        )
        return ResearchResponse(
            answer=cached_answer,
            sources=cached_sources,
            key_findings=cached_findings,
            session_id=session_id,
        )

    # 2. Load recent conversation history for multi-turn context
    chat_history = await _load_session_history(session, session_id)

    # 3. Check if background prefetch has pre-fetched sources (skip for follow-ups)
    prefetched_sources = (
        [] if is_conversational_followup(safe_raw_query, chat_history) else get_fresh_prefetched_sources(raw_query)
    )

    # 4. Agent Research Execution
    try:
        if chat_history:
            result = await run_research(
                safe_raw_query,
                session_id,
                prefetched_sources,
                reasoning_mode=reasoning_mode,
                chat_history=chat_history,
            )
        else:
            result = await run_research(
                clean_query,
                session_id,
                prefetched_sources,
                reasoning_mode=reasoning_mode,
            )
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    except Exception:
        logger.exception("Agent execution error for session_id=%s", session_id)
        raise HTTPException(status_code=500, detail="Internal agent execution error.") from None

    if result.get("error"):
        raise HTTPException(status_code=502, detail=result["error"])

    answer = result.get("answer") or ""
    sources = assign_source_ids(result.get("sources") or [])
    key_findings = result.get("key_findings") or []

    output_guard = check_output_rails(answer)
    answer = output_guard.sanitized_text

    # Validate that every [Sx] citation in the answer maps to a real source
    if output_guard.allowed:
        citation_error = validate_citations(answer, sources)
        if citation_error:
            logger.warning("Route-level citation validation failed: %s", citation_error)
            answer = build_evidence_fallback(clean_query, sources)

    # 4. Store complete synthesis in Redis cache
    if answer:
        set_cached_result(
            cache_key,
            {"answer": answer, "sources": sources, "key_findings": key_findings},
            expire_seconds=settings.CACHE_EXPIRATION_SECONDS,
        )

    # 5. Persist to chat session database
    await persist_chat_exchange(
        session=session,
        session_id=session_id,
        query=raw_query,
        answer=answer,
        sources=sources,
        key_findings=key_findings,
        user_id=uid,
    )

    return ResearchResponse(
        answer=answer,
        sources=sources,
        key_findings=key_findings,
        session_id=session_id,
    )


@router.post("/upload", response_model=PdfUploadResponse)
async def upload_research_pdf(
    file: UploadFile = File(...),
    session_id: str = Form(...),
    session: AsyncSession = Depends(get_session),
    current_user: User = Depends(get_current_user),
) -> PdfUploadResponse:
    """Extract and index a PDF for retrieval within one chat session."""
    sid = session_id.strip()
    if not sid or len(sid) > 64:
        raise HTTPException(status_code=422, detail="A valid session_id is required.")

    uid = current_user.id
    existing_chat = await _check_session_access(session, sid, uid)

    filename = (file.filename or "").replace("\\", "/").rsplit("/", 1)[-1]
    if not filename.lower().endswith(".pdf"):
        raise HTTPException(status_code=400, detail="Only PDF files can be uploaded.")

    content = await file.read(MAX_PDF_BYTES + 1)
    if len(content) > MAX_PDF_BYTES:
        raise HTTPException(status_code=413, detail="PDF exceeds the 20 MB upload limit.")
    if not content.startswith(b"%PDF-"):
        raise HTTPException(status_code=400, detail="The uploaded file is not a valid PDF.")

    try:
        import pymupdf

        with pymupdf.open(stream=content, filetype="pdf") as document:
            pages = [
                {"page_number": page_number, "text": page.get_text("text")}
                for page_number, page in enumerate(document, start=1)
            ]
    except Exception:
        logger.exception("Failed to extract text from PDF filename=%s session=%s", filename, sid)
        raise HTTPException(status_code=400, detail="Could not read the uploaded PDF.") from None
    finally:
        # Release up to 20 MB raw PDF buffer immediately before vector embedding & DB work
        del content
        await file.close()

    total_chars = sum(len(str(page["text"])) for page in pages)
    if not pages or not total_chars:
        raise HTTPException(status_code=422, detail="The PDF contains no extractable text.")

    try:
        indexed_chunks = await asyncio.to_thread(_save_session_pdf, sid, filename, pages)
    except Exception:
        logger.exception("Failed to index PDF filename=%s session=%s", filename, sid)
        try:
            await asyncio.to_thread(delete_pdf_document, sid, filename)
        except Exception:
            logger.exception("Cleanup failed after PDF indexing error for session=%s", sid)
        raise HTTPException(status_code=500, detail="Failed to index the uploaded PDF.") from None

    if indexed_chunks == 0:
        raise HTTPException(status_code=422, detail="The PDF contains no indexable text.")

    now = datetime.now(timezone.utc)
    try:
        if existing_chat is None:
            chat = ChatSession(
                id=sid,
                user_id=uid,
                title=filename[:255],
                created_at=now,
                updated_at=now,
            )
            session.add(chat)
        else:
            if uid is not None and existing_chat.user_id is None:
                existing_chat.user_id = uid
            existing_chat.updated_at = now
        await session.commit()
    except Exception:
        await session.rollback()
        try:
            await asyncio.to_thread(delete_pdf_document, sid, filename)
        except Exception:
            logger.exception("Failed Chroma rollback after DB error for session=%s", sid)
        logger.exception("Failed to persist PDF upload session metadata session=%s", sid)
        raise HTTPException(status_code=500, detail="Failed to save PDF session state.") from None

    preview = next((str(page["text"]).strip() for page in pages if page["text"]), "")
    return PdfUploadResponse(
        session_id=sid,
        filename=filename,
        page_count=len(pages),
        total_chars=total_chars,
        preview=preview[:500],
        message="PDF uploaded and indexed for session research.",
    )


@router.post("/prefetch")
async def trigger_prefetch(request: ResearchRequest, background_tasks: BackgroundTasks):
    """
    Non-blocking endpoint called on user typing / prompt hover:
    Pre-warms search results and sources in Redis in the background.
    """
    query = request.query.strip()
    if query:
        background_tasks.add_task(background_prefetch_and_cache, query)
    return {"status": "prefetch_scheduled", "query": query}


@router.post("/async")
async def create_research_async(
    request: ResearchRequest,
    session: AsyncSession = Depends(get_session),
    current_user: User = Depends(get_current_user),
):
    """Enqueue deep research task to Celery distributed worker queue."""
    from app.core.celery_app import execute_research_task

    raw_query = request.query.strip()
    if not raw_query:
        raise HTTPException(status_code=422, detail="A research query is required.")
    input_guard = await check_input_rails_async(raw_query)
    if not input_guard.allowed:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=input_guard.reason or "Query blocked by security guardrails.",
        )
    safe_raw_query = input_guard.sanitized_text or raw_query

    sid = request.session_id.strip() if request.session_id else None
    if sid:
        await _check_session_access(session, sid, current_user.id)
        await _check_pdf_session_access(session, sid, current_user)

    reasoning_mode = request.reasoning_mode or "deep_think"
    clean_query = normalize_query(safe_raw_query)
    cache_key = get_preprocessed_cache_key(clean_query, sid, reasoning_mode)

    cached = get_cached_result(cache_key)
    if cached:
        if sid:
            await persist_chat_exchange(
                session=session,
                session_id=sid,
                query=raw_query,
                answer=cached.get("answer", ""),
                sources=cached.get("sources", []),
                key_findings=cached.get("key_findings", []),
                user_id=current_user.id,
            )
        return {
            "status": "completed",
            "cached": True,
            "result": cached,
        }

    prefetched_sources = get_fresh_prefetched_sources(raw_query)
    task_id = uuid4().hex
    task_record = ResearchTask(
        id=task_id,
        user_id=current_user.id,
        session_id=sid,
        query=raw_query,
        reasoning_mode=reasoning_mode,
        status="pending",
        persisted=False,
    )
    session.add(task_record)
    await session.commit()

    try:
        execute_research_task.apply_async(
            args=[
                clean_query,
                sid,
                current_user.id,
                reasoning_mode,
                prefetched_sources,
            ],
            task_id=task_id,
        )
    except Exception:
        logger.exception("Could not enqueue research task_id=%s", task_id)
        task_record.status = "failed"
        task_record.updated_at = datetime.now(timezone.utc)
        await session.commit()
        raise HTTPException(
            status_code=503,
            detail="Research queue is unavailable. Please try again.",
        ) from None

    return {
        "task_id": task_id,
        "status": "pending",
        "message": "Research task queued to Celery worker.",
    }


@router.get("/stream")
async def stream_research(
    query: str = Query(..., min_length=1, max_length=2000, description="Research query to stream"),
    session_id: str = Query(default="", max_length=64, description="Optional chat session ID"),
    reasoning_mode: Literal["standard", "deep_think"] = Query(
        default="deep_think",
        description="Reasoning mode ('standard' or 'deep_think')",
    ),
    token: str | None = Depends(oauth2_scheme),
):
    """
    Real-time SSE Token Streaming endpoint.

    Events emitted:
    - ``thought``  — step-by-step progress messages
    - ``source``   — JSON of each citation found during search
    - ``token``    — streamed LLM synthesis chunk
    - ``replace``  — replacement answer if post-stream citation validation falls back
    - ``done``     — final JSON payload with session_id
    - ``error``    — safe error message if something goes wrong
    """
    raw_query = query.strip()
    if not raw_query:
        raise HTTPException(status_code=422, detail="A research query is required.")
    input_guard = await check_input_rails_async(raw_query)
    if not input_guard.allowed:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=input_guard.reason or "Query blocked by security guardrails.",
        )
    safe_raw_query = input_guard.sanitized_text or raw_query
    clean_query = normalize_query(safe_raw_query)
    sid = session_id.strip() or f"sess_{uuid4().hex[:12]}"

    # Use a short-lived DB session strictly for pre-stream auth/access checks & history load
    # so no PostgreSQL connection or ORM identity map is pinned during LLM streaming.
    from app.main import app as fastapi_app

    session_dep = fastapi_app.dependency_overrides.get(get_session, get_session)
    pre_gen = session_dep()
    pre_session: AsyncSession = await anext(pre_gen)
    chat_history: list[dict[str, str]] = []
    try:
        current_user = await get_optional_user(token=token, session=pre_session)
        uid = current_user.id if current_user else None
        await _check_session_access(pre_session, sid, uid)
        await _check_pdf_session_access(pre_session, sid, current_user)
        chat_history = await _load_session_history(pre_session, sid)
    finally:
        try:
            await anext(pre_gen)
        except StopAsyncIteration:
            pass

    # Avoid stale cache hits on conversational follow-ups that depend on prior turns
    use_cache = not bool(chat_history)
    cache_key = get_preprocessed_cache_key(safe_raw_query, sid, reasoning_mode)

    async def _persist_stream_exchange(
        final_answer: str,
        final_sources: list,
        final_findings: list,
    ) -> None:
        active_dep = fastapi_app.dependency_overrides.get(get_session)
        if active_dep is not None:
            dep_gen = active_dep()
            db_sess: AsyncSession = await anext(dep_gen)
            try:
                await persist_chat_exchange(
                    session=db_sess,
                    session_id=sid,
                    query=raw_query,
                    answer=final_answer,
                    sources=final_sources,
                    key_findings=final_findings,
                    user_id=uid,
                )
            finally:
                try:
                    await anext(dep_gen)
                except StopAsyncIteration:
                    pass
        else:
            async with AsyncSessionLocal() as db_sess:
                await persist_chat_exchange(
                    session=db_sess,
                    session_id=sid,
                    query=raw_query,
                    answer=final_answer,
                    sources=final_sources,
                    key_findings=final_findings,
                    user_id=uid,
                )

    async def event_generator() -> AsyncGenerator[str, None]:
        try:
            yield _sse_event("thought", "Checking knowledge cache...")
            await asyncio.sleep(0)

            cached = get_cached_result(cache_key) if use_cache else None
            if cached:
                yield _sse_event("thought", "Cache hit — streaming stored synthesis...")
                await asyncio.sleep(0)

                answer: str = cached.get("answer", "")
                sources: list = assign_source_ids(cached.get("sources", []))
                key_findings: list = cached.get("key_findings", [])
                citation_error = validate_citations(answer, sources)
                if citation_error:
                    answer = build_evidence_fallback(clean_query, sources)

                for chunk in _chunk_text(answer, size=6):
                    yield _sse_event("token", chunk)
                    await asyncio.sleep(0.015)

                for src in sources:
                    yield _sse_event("source", json.dumps(src))
                    await asyncio.sleep(0)

                await _persist_stream_exchange(answer, sources, key_findings)

                yield _sse_event("done", json.dumps({
                    "session_id": sid,
                    "reasoning_mode": reasoning_mode,
                    "cached": True,
                    "key_findings": key_findings,
                }))
                return

            plan_state = planner_node({"query": clean_query, "reasoning_mode": reasoning_mode})
            if plan_state.get("error"):
                yield _sse_event("error", plan_state["error"])
                return

            followup_mode = is_conversational_followup(safe_raw_query, chat_history)
            if followup_mode:
                yield _sse_event("thought", "Thinking with conversation context...")
            else:
                mode_label = "Deep Think" if reasoning_mode == "deep_think" else "Standard"
                yield _sse_event(
                    "thought",
                    f"Planning ({mode_label}) — retrieving session papers and web sources...",
                )
            await asyncio.sleep(0)

            sources: list = []
            key_findings: list = []
            if not followup_mode:
                try:
                    prefetched_sources = get_fresh_prefetched_sources(raw_query)
                    retrieval = await asyncio.to_thread(
                        research_node,
                        {
                            "query": safe_raw_query,
                            "session_id": sid,
                            "reasoning_mode": reasoning_mode,
                            "prefetched_sources": prefetched_sources,
                            "chat_history": chat_history,
                        },
                    )
                except Exception:
                    logger.exception("Streaming retrieval failed for session=%s", sid)
                    yield _sse_event("error", "Unable to retrieve research sources. Please try again.")
                    return

                if retrieval.get("error"):
                    yield _sse_event("error", retrieval["error"])
                    return

                sources = assign_source_ids(retrieval.get("sources") or [])
                sources, _ = sanitize_retrieved_sources(sources)
                key_findings = retrieval.get("key_findings") or []
                for src in sources:
                    yield _sse_event("source", json.dumps(src))
                    await asyncio.sleep(0)

            conflicts: list[str] = []
            sub_questions: list[str] = []
            if reasoning_mode == "deep_think" and sources:
                sub_questions = _decompose_query(safe_raw_query)
                reflection = reflect_node({"query": safe_raw_query, "sources": sources})
                conflicts = reflection.get("conflicts") or []
                yield _sse_event(
                    "thought",
                    f"Synthesizing answer from {len(sources)} source(s)...",
                )
                await asyncio.sleep(0)

            answer_parts: list[str] = []
            history_messages = build_chat_history_messages(chat_history)
            if settings.GROQ_API_KEY and (sources or followup_mode or chat_history):
                model = get_cached_llm(streaming=True)
                system_prompt = get_system_prompt(reasoning_mode)
                try:
                    if sources and reasoning_mode == "deep_think":
                        prompt = _build_deep_think_prompt(
                            safe_raw_query, sub_questions, sources, conflicts
                        )
                    else:
                        prompt = build_synthesis_prompt(safe_raw_query, sources)

                    async for chunk in model.astream(
                        [
                            SystemMessage(content=system_prompt),
                            *history_messages,
                            HumanMessage(content=prompt),
                        ]
                    ):
                        token_text = chunk.content if isinstance(chunk.content, str) else ""
                        if token_text:
                            answer_parts.append(token_text)
                            yield _sse_event("token", token_text)
                            await asyncio.sleep(0)
                except Exception as exc:
                    logger.exception("Streaming research synthesis failed")
                    fallback = (
                        build_evidence_fallback(safe_raw_query, sources, exc)
                        if sources
                        else "I ran into a temporary issue generating a response. Please try again."
                    )
                    if answer_parts:
                        answer_parts = [fallback]
                        yield _sse_event("replace", fallback)
                    else:
                        for chunk in _chunk_text(fallback, size=8):
                            answer_parts.append(chunk)
                            yield _sse_event("token", chunk)
                            await asyncio.sleep(0.02)

                answer = "".join(answer_parts)
                if answer:
                    output_guard = check_output_rails(answer)
                    if (not output_guard.allowed) or output_guard.redactions:
                        answer = output_guard.sanitized_text
                        yield _sse_event("replace", answer)
                        await asyncio.sleep(0)

                    if output_guard.allowed and sources:
                        citation_error = validate_citations(answer, sources)
                        if citation_error:
                            logger.warning("SSE citation validation failed: %s", citation_error)
                            answer = build_evidence_fallback(safe_raw_query, sources)
                            yield _sse_event("replace", answer)
                            await asyncio.sleep(0)
            else:
                synth_fn = (
                    deep_think_synthesize_node
                    if reasoning_mode == "deep_think"
                    else synthesize_node
                )
                synthesis = await asyncio.to_thread(
                    synth_fn,
                    {
                        "query": safe_raw_query,
                        "sources": sources,
                        "key_findings": key_findings,
                        "conflicts": conflicts,
                        "chat_history": chat_history,
                    },
                )
                answer = synthesis.get("answer") or ""
                for chunk in _chunk_text(answer, size=6):
                    yield _sse_event("token", chunk)
                    await asyncio.sleep(0.015)

            if answer and use_cache:
                set_cached_result(
                    cache_key,
                    {"answer": answer, "sources": sources, "key_findings": key_findings},
                    expire_seconds=settings.CACHE_EXPIRATION_SECONDS,
                )

            yield _sse_event("thought", "Synthesis complete — saving to research history...")
            await asyncio.sleep(0)

            await _persist_stream_exchange(answer, sources, key_findings)

            yield _sse_event("done", json.dumps({
                "session_id": sid,
                "reasoning_mode": reasoning_mode,
                "cached": False,
                "key_findings": key_findings,
            }))
        except asyncio.CancelledError:
            logger.info("SSE stream cancelled by client for session=%s", sid)
            return
        except Exception:
            logger.exception("Unhandled error in SSE stream for session=%s", sid)
            yield _sse_event("error", "The research stream failed unexpectedly. Please try again.")

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "X-Accel-Buffering": "no",
            "Connection": "keep-alive",
        },
    )


def _chunk_text(text: str, size: int = 6) -> list[str]:
    """Split text into word-grouped chunks for simulated streaming."""
    words = text.split(" ")
    chunks = []
    for i in range(0, len(words), size):
        chunk = " ".join(words[i : i + size])
        if i + size < len(words):
            chunk += " "
        chunks.append(chunk)
    return chunks


@router.get("/task/{task_id}")
async def get_task_status(
    task_id: str,
    session: AsyncSession = Depends(get_session),
    current_user: User = Depends(get_current_user),
):
    """Poll status of an asynchronous research Celery task owned by the current user."""
    task_record = await session.scalar(
        select(ResearchTask).where(
            ResearchTask.id == task_id,
            ResearchTask.user_id == current_user.id,
        )
    )
    if task_record is None:
        raise HTTPException(status_code=404, detail="Research task not found")

    if task_record.session_id:
        await _check_session_access(session, task_record.session_id, current_user.id)

    try:
        from app.core.celery_app import celery_app

        task_result = celery_app.AsyncResult(task_id)
        state = task_result.state
        if state == "SUCCESS":
            result = task_result.result
            target_session_id = task_record.session_id or (
                result.get("session_id") if isinstance(result, dict) else None
            )
            if target_session_id:
                await _check_session_access(session, target_session_id, current_user.id)

            if (
                not task_record.persisted
                and target_session_id
                and isinstance(result, dict)
                and result.get("answer")
            ):
                await persist_chat_exchange(
                    session=session,
                    session_id=target_session_id,
                    query=task_record.query,
                    answer=result.get("answer", ""),
                    sources=result.get("sources", []),
                    key_findings=result.get("key_findings", []),
                    user_id=current_user.id,
                )
                task_record.persisted = True

            if task_record.status != "completed":
                task_record.status = "completed"
                task_record.updated_at = datetime.now(timezone.utc)
            await session.commit()

            return {
                "task_id": task_id,
                "status": "completed",
                "result": result,
            }
        elif state == "FAILURE":
            logger.error("Celery task_id=%s failed: %s", task_id, task_result.info)
            task_record.status = "failed"
            task_record.updated_at = datetime.now(timezone.utc)
            await session.commit()
            return {
                "task_id": task_id,
                "status": "failed",
                "error": "Research task failed.",
            }
        else:
            return {
                "task_id": task_id,
                "status": state.lower(),
            }
    except HTTPException:
        raise
    except Exception:
        logger.exception("Unable to check Celery task status for task_id=%s", task_id)
        raise HTTPException(
            status_code=503, detail="Unable to check task status."
        ) from None