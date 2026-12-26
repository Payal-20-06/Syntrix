import json
import logging
import threading
import time
from typing import Any

import redis
import requests
from requests.adapters import HTTPAdapter

from app.core.config import settings

logger = logging.getLogger(__name__)

_redis_lock = threading.Lock()
_redis_client: redis.Redis | None = None
_upstash_session: requests.Session | None = None
_next_retry_at: float = 0.0
_RETRY_COOLDOWN_SECONDS = 15.0


def _get_upstash_session() -> requests.Session:
    global _upstash_session
    if _upstash_session is None:
        with _redis_lock:
            if _upstash_session is None:
                sess = requests.Session()
                adapter = HTTPAdapter(pool_connections=4, pool_maxsize=16, max_retries=1)
                sess.mount("https://", adapter)
                sess.mount("http://", adapter)
                _upstash_session = sess
    return _upstash_session


def _upstash_command(command: list[Any]) -> tuple[bool, Any]:
    """Execute a Redis command via Upstash REST API (`UPSTASH_REDIS_REST_URL`)."""
    url = settings.UPSTASH_REDIS_REST_URL.strip().rstrip("/")
    token = settings.UPSTASH_REDIS_REST_TOKEN.strip()
    if not url or not token:
        return False, None
    try:
        res = _get_upstash_session().post(
            url,
            headers={
                "Authorization": f"Bearer {token}",
                "Content-Type": "application/json",
            },
            json=command,
            timeout=3.0,
        )
        if res.status_code != 200:
            logger.warning("Upstash REST returned status %s", res.status_code)
            return False, None
        body = res.json()
        if "error" in body and body["error"]:
            logger.warning("Upstash REST error: %s", body["error"])
            return False, None
        return True, body.get("result")
    except Exception as exc:
        logger.warning("Upstash REST command failed: %s", exc)
        return False, None


class UpstashRestRedisAdapter:
    """Minimal redis-compatible adapter backed by Upstash Redis REST API."""

    def ping(self) -> bool:
        ok, res = _upstash_command(["PING"])
        return ok and str(res).upper() == "PONG"

    def get(self, key: str) -> str | None:
        ok, res = _upstash_command(["GET", key])
        if not ok or res is None:
            return None
        return str(res)

    def setex(self, key: str, expire_seconds: int, value: str) -> bool:
        ok, _ = _upstash_command(["SETEX", key, int(expire_seconds), value])
        return ok

    def incr(self, key: str) -> int:
        ok, res = _upstash_command(["INCR", key])
        if not ok or res is None:
            raise RuntimeError("Upstash INCR failed")
        return int(res)

    def expire(self, key: str, seconds: int) -> bool:
        ok, _ = _upstash_command(["EXPIRE", key, int(seconds)])
        return ok

    def ttl(self, key: str) -> int:
        ok, res = _upstash_command(["TTL", key])
        if not ok or res is None:
            return -1
        return int(res)

    def close(self) -> None:
        return None


_upstash_adapter = UpstashRestRedisAdapter()


def close_redis_client() -> None:
    """Close shared Redis / Upstash REST connection pools cleanly on shutdown."""
    global _redis_client, _upstash_session
    with _redis_lock:
        if _redis_client is not None:
            try:
                _redis_client.close()
            except Exception:
                logger.debug("Ignoring error while closing Redis client", exc_info=True)
            _redis_client = None
        if _upstash_session is not None:
            try:
                _upstash_session.close()
            except Exception:
                logger.debug("Ignoring error while closing Upstash HTTP session", exc_info=True)
            _upstash_session = None


def _invalidate_broken_client(client: Any) -> None:
    global _redis_client, _next_retry_at
    with _redis_lock:
        if _redis_client is client:
            try:
                client.close()
            except Exception:
                pass
            _redis_client = None
            _next_retry_at = time.monotonic() + _RETRY_COOLDOWN_SECONDS


def get_redis_client() -> Any | None:
    """Return Upstash REST adapter when configured, else a pooled TCP redis.Redis client."""
    if settings.is_upstash_rest_configured:
        return _upstash_adapter

    global _redis_client, _next_retry_at
    if _redis_client is not None:
        return _redis_client

    now = time.monotonic()
    if now < _next_retry_at:
        return None

    with _redis_lock:
        if _redis_client is not None:
            return _redis_client
        now = time.monotonic()
        if now < _next_retry_at:
            return None

        candidate: redis.Redis | None = None
        try:
            candidate = redis.from_url(
                settings.REDIS_URL,
                decode_responses=True,
                socket_connect_timeout=1.5,
                socket_timeout=1.5,
                max_connections=20,
                health_check_interval=30,
            )
            candidate.ping()
            _redis_client = candidate
        except Exception as exc:
            if candidate is not None:
                try:
                    candidate.close()
                except Exception:
                    pass
            _next_retry_at = time.monotonic() + _RETRY_COOLDOWN_SECONDS
            logger.warning("Redis is not reachable (%s). Falling back to direct execution.", exc)
            _redis_client = None
    return _redis_client


def get_cached_result(key: str) -> dict[str, Any] | None:
    """Retrieve cached research or query result from Upstash/Redis."""
    client = get_redis_client()
    if client is None:
        return None
    try:
        cached_data = client.get(key)
        if cached_data:
            return json.loads(cached_data)
    except Exception as exc:
        logger.warning("Redis GET error for key %s: %s", key, exc)
        _invalidate_broken_client(client)
    return None


def set_cached_result(key: str, data: dict[str, Any], expire_seconds: int = 3600) -> bool:
    """Cache research result in Upstash/Redis with TTL expiration."""
    client = get_redis_client()
    if client is None:
        return False
    try:
        return bool(client.setex(key, expire_seconds, json.dumps(data)))
    except Exception as exc:
        logger.warning("Redis SET error for key %s: %s", key, exc)
        _invalidate_broken_client(client)
    return False
