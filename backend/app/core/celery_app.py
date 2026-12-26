import asyncio
from datetime import datetime, timezone
import logging
from celery import Celery
from sqlalchemy.pool import NullPool
from app.core.config import settings
from app.core.preprocessing import get_preprocessed_cache_key

logger = logging.getLogger(__name__)

celery_app = Celery(
    "syntrix_research_tasks",
    broker=settings.CELERY_BROKER_URL,
    backend=settings.CELERY_RESULT_BACKEND,
)

celery_app.conf.update(
    task_serializer="json",
    accept_content=["json"],
    result_serializer="json",
    timezone="UTC",
    enable_utc=True,
    task_track_started=True,
    task_time_limit=300,  # 5 min hard limit
    task_soft_time_limit=240,  # 4 min soft limit
    result_expires=3600,  # Expire task results in Redis after 1 hour to prevent Redis RAM bloat
    worker_max_tasks_per_child=50,  # Recycle worker child processes to prevent long-term memory drift
    worker_max_memory_per_child=400_000,  # 400 MB RSS cap per worker child (in KB)
    worker_prefetch_multiplier=1,
    broker_connection_retry_on_startup=True,
)


async def _persist_async_task_completion(
    task_id: str,
    user_id: int | None,
    session_id: str | None,
    query: str,
    answer: str,
    sources: list,
    key_findings: list,
) -> None:
    """Persist completed Celery research results to PostgreSQL and mark task persisted."""
    from sqlalchemy import select
    from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
    from app.db.models import ChatMessage, ChatSession, ResearchTask

    # Use NullPool inside one-shot worker event loops so no idle pool objects leak per task
    worker_engine = create_async_engine(
        settings.DATABASE_URL,
        echo=False,
        poolclass=NullPool,
    )
    session_factory = async_sessionmaker(
        bind=worker_engine,
        class_=AsyncSession,
        expire_on_commit=False,
    )
    try:
        async with session_factory() as db:
            task_record = await db.scalar(select(ResearchTask).where(ResearchTask.id == task_id))
            if session_id:
                chat = await db.scalar(select(ChatSession).where(ChatSession.id == session_id))
                if not chat:
                    title = query[:57] + "..." if len(query) > 60 else query
                    chat = ChatSession(id=session_id, user_id=user_id, title=title)
                    db.add(chat)
                    await db.flush()
                elif chat.user_id is None or chat.user_id == user_id:
                    chat.updated_at = datetime.now(timezone.utc)
                    if user_id is not None and chat.user_id is None:
                        chat.user_id = user_id
                else:
                    chat = None

                if chat is not None and (not task_record or not task_record.persisted):
                    db.add(ChatMessage(session_id=session_id, role="user", content=query))
                    db.add(
                        ChatMessage(
                            session_id=session_id,
                            role="assistant",
                            content=answer,
                            sources=sources,
                            key_findings=key_findings,
                        )
                    )
                    if task_record:
                        task_record.persisted = True

            if task_record:
                task_record.status = "completed"
                task_record.updated_at = datetime.now(timezone.utc)
            await db.commit()
    except Exception:
        logger.exception("Failed persisting Celery completion for task_id=%s", task_id)
    finally:
        await worker_engine.dispose()


@celery_app.task(bind=True, name="app.core.celery_app.execute_research_task")
def execute_research_task(
    self,
    query: str,
    session_id: str | None = None,
    user_id: int | None = None,
    reasoning_mode: str = "deep_think",
    prefetched_sources: list[dict] | None = None,
) -> dict:
    """Background Celery task that coordinates the LangGraph research agent."""
    from app.agent.graph import run_research
    from app.agent.nodes import assign_source_ids, build_evidence_fallback, validate_citations
    from app.core.redis import set_cached_result

    loop = asyncio.new_event_loop()
    asyncio.set_event_loop(loop)
    try:
        result = loop.run_until_complete(
            run_research(
                query,
                session_id=session_id,
                prefetched_sources=prefetched_sources,
                reasoning_mode=reasoning_mode,
            )
        )
        if result.get("error"):
            raise RuntimeError(result["error"])

        answer = result.get("answer") or ""
        sources = assign_source_ids(result.get("sources") or [])
        key_findings = result.get("key_findings") or []

        citation_error = validate_citations(answer, sources)
        if citation_error:
            answer = build_evidence_fallback(query, sources)

        cache_key = get_preprocessed_cache_key(query, session_id, reasoning_mode)
        set_cached_result(
            cache_key,
            {"answer": answer, "sources": sources, "key_findings": key_findings},
            expire_seconds=settings.CACHE_EXPIRATION_SECONDS,
        )

        loop.run_until_complete(
            _persist_async_task_completion(
                task_id=self.request.id,
                user_id=user_id,
                session_id=session_id,
                query=query,
                answer=answer,
                sources=sources,
                key_findings=key_findings,
            )
        )

        return {
            "query": query,
            "session_id": session_id,
            "reasoning_mode": reasoning_mode,
            "answer": answer,
            "sources": sources,
            "key_findings": key_findings,
            "status": "completed",
        }
    finally:
        try:
            loop.run_until_complete(loop.shutdown_asyncgens())
        except Exception:
            pass
        asyncio.set_event_loop(None)
        loop.close()
