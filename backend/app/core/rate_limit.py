from collections import deque
import logging
import threading
import time

from app.core.redis import get_redis_client

logger = logging.getLogger(__name__)
_memory_lock = threading.Lock()
_memory_buckets: dict[str, deque[float]] = {}
_MAX_MEMORY_BUCKETS = 4096
_SWEEP_INTERVAL_SECONDS = 60.0
_MAX_BUCKET_TTL_SECONDS = 3600.0
_last_sweep_at: float = 0.0


def _sweep_expired_buckets_locked(now: float) -> None:
    """Evict expired timestamps and empty keys so _memory_buckets stays strictly bounded."""
    global _last_sweep_at
    if (
        len(_memory_buckets) < _MAX_MEMORY_BUCKETS
        and (now - _last_sweep_at) < _SWEEP_INTERVAL_SECONDS
    ):
        return

    _last_sweep_at = now
    stale_cutoff = now - _MAX_BUCKET_TTL_SECONDS
    empty_keys = [
        k for k, dq in _memory_buckets.items() if not dq or dq[-1] <= stale_cutoff
    ]
    for k in empty_keys:
        _memory_buckets.pop(k, None)

    # Hard cap eviction (oldest last-seen bucket first) against high-cardinality IP floods
    if len(_memory_buckets) >= _MAX_MEMORY_BUCKETS:
        overflow = len(_memory_buckets) - (_MAX_MEMORY_BUCKETS // 2)
        oldest_keys = sorted(
            _memory_buckets.keys(),
            key=lambda k: _memory_buckets[k][-1] if _memory_buckets[k] else 0.0,
        )[:overflow]
        for k in oldest_keys:
            _memory_buckets.pop(k, None)


def check_rate_limit(key: str, limit: int, window_seconds: int) -> tuple[bool, int]:
    """
    Sliding-window / fixed-window rate limit check.
    Returns (allowed, retry_after_seconds).
    Uses Redis when available and falls back to a bounded thread-safe in-process store.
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
        _sweep_expired_buckets_locked(now)
        bucket = _memory_buckets.get(key)
        if bucket is not None:
            while bucket and bucket[0] <= cutoff:
                bucket.popleft()
            if not bucket:
                _memory_buckets.pop(key, None)
                bucket = None

        if bucket is not None and len(bucket) >= limit:
            retry_after = max(int(bucket[0] + window_seconds - now) + 1, 1)
            return False, retry_after

        if bucket is None:
            bucket = deque()
            _memory_buckets[key] = bucket
        bucket.append(now)
        return True, 0


def reset_rate_limits() -> None:
    """Clear in-memory rate limit buckets (intended for tests)."""
    global _last_sweep_at
    with _memory_lock:
        _memory_buckets.clear()
        _last_sweep_at = 0.0
