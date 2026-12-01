import json
import logging
from typing import Any
import redis
from app.core.config import settings

logger = logging.getLogger(__name__)

# Lazy singleton redis client
_redis_client: redis.Redis | None = None


def get_redis_client() -> redis.Redis | None:
    global _redis_client
    if _redis_client is None:
        try:
            _redis_client = redis.from_url(
                settings.REDIS_URL,
                decode_responses=True,
                socket_connect_timeout=1.5,
                socket_timeout=1.5,
            )
            # Ping to verify active connection
            _redis_client.ping()
        except Exception as exc:
            logger.warning("Redis is not reachable (%s). Falling back to direct execution.", exc)
            _redis_client = None
    return _redis_client


def get_cached_result(key: str) -> dict[str, Any] | None:
    """Retrieve cached research or query result from Redis."""
    try:
        client = get_redis_client()
        if client:
            cached_data = client.get(key)
            if cached_data:
                return json.loads(cached_data)
    except Exception as exc:
        logger.warning("Redis GET error for key %s: %s", key, exc)
    return None


def set_cached_result(key: str, data: dict[str, Any], expire_seconds: int = 3600) -> bool:
    """Cache research result in Redis with TTL expiration."""
    try:
        client = get_redis_client()
        if client:
            client.setex(key, expire_seconds, json.dumps(data))
            return True
    except Exception as exc:
        logger.warning("Redis SET error for key %s: %s", key, exc)
    return False
