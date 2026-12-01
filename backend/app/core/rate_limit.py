import threading
import time
import logging
from collections import defaultdict, deque

from app.core.redis import get_redis_client

logger = logging.getLogger(__name__)
_memory_lock = threading.Lock()
_memory_buckets: dict[str, deque[float]] = defaultdict(deque)


def check_rate_limit(key: str, limit: int, window_seconds: int) -> tuple[bool, int]:
    """
    Sliding-window / fixed-window rate limit check.
    Returns (allowed, retry_after_seconds).
    Uses Redis when available and falls back to an in-process thread-safe store.
    """
    client = get_redis_client()
    if client is not None:
        try:
            redis_key = f"rl:{key}"
            count = client.incr(redis_key)
            if count == 1:
                client.expire(redis_key, window_seconds)
            if count > limit:
                ttl = client.ttl(redis_key)
                retry_after = max(int(ttl) if ttl and ttl > 0 else window_seconds, 1)
                return False, retry_after
            return True, 0
        except Exception:
            logger.exception("Redis rate-limit check failed; using process-local limits.")

    now = time.monotonic()
    cutoff = now - window_seconds
    with _memory_lock:
        bucket = _memory_buckets[key]
        while bucket and bucket[0] <= cutoff:
            bucket.popleft()
        if len(bucket) >= limit:
            retry_after = max(int(bucket[0] + window_seconds - now) + 1, 1)
            return False, retry_after
        bucket.append(now)
        return True, 0


def reset_rate_limits() -> None:
    """Clear in-memory rate limit buckets (intended for tests)."""
    with _memory_lock:
        _memory_buckets.clear()
