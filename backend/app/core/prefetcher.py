import asyncio
import logging
import time
from app.core.preprocessing import normalize_query, get_preprocessed_cache_key
from app.core.redis import get_cached_result, set_cached_result
from app.agent.tools import web_search

logger = logging.getLogger(__name__)
PREFETCH_TTL_SECONDS = 1800
PREFETCH_MAX_AGE_SECONDS = 900

_background_tasks: set[asyncio.Task] = set()


def get_fresh_prefetched_sources(query: str, now: float | None = None) -> list[dict]:
    """Return valid sources from a recent prefetch, or an empty list if stale."""
    cache_key = f"prefetch:{get_preprocessed_cache_key(query)}"
    cached = get_cached_result(cache_key)
    if not cached:
        return []

    prefetched_at = cached.get("prefetched_at")
    current_time = time.time() if now is None else now
    if (
        not isinstance(prefetched_at, (int, float))
        or prefetched_at > current_time
        or current_time - prefetched_at > PREFETCH_MAX_AGE_SECONDS
    ):
        return []

    sources = cached.get("sources")
    return sources if isinstance(sources, list) else []


async def background_prefetch_and_cache(query: str) -> None:
    """
    Background worker task executed via FastAPI BackgroundTasks:
    Pre-retrieves sources and caches results without blocking user request lifecycle.
    """
    normalized = normalize_query(query)
    cache_key = get_preprocessed_cache_key(query)

    if get_cached_result(cache_key) or get_cached_result(f"prefetch:{cache_key}"):
        return

    try:
        loop = asyncio.get_running_loop()
        sources = await loop.run_in_executor(None, web_search, normalized, 5)

        if sources:
            key_findings = [
                source["snippet"].strip()
                for source in sources
                if source.get("snippet")
            ][:5]

            payload = {
                "prefetched": True,
                "prefetched_at": time.time(),
                "query": normalized,
                "sources": sources,
                "key_findings": key_findings,
            }
            set_cached_result(
                f"prefetch:{cache_key}",
                payload,
                expire_seconds=PREFETCH_TTL_SECONDS,
            )
            logger.info("Background prefetch completed for: '%s'", normalized)
    except asyncio.CancelledError:
        raise
    except Exception as exc:
        logger.warning("Background prefetch failed for '%s': %s", normalized, exc)


async def warmup_popular_topics(topics: list[str]) -> None:
    """Pre-warm cache on application startup with tracked background tasks."""
    for topic in topics:
        task = asyncio.create_task(background_prefetch_and_cache(topic))
        _background_tasks.add(task)
        task.add_done_callback(_background_tasks.discard)


async def cancel_background_prefetch_tasks() -> None:
    """Cancel any in-flight warmup tasks during application shutdown."""
    if not _background_tasks:
        return
    pending = list(_background_tasks)
    for task in pending:
        task.cancel()
    await asyncio.gather(*pending, return_exceptions=True)
    _background_tasks.clear()
