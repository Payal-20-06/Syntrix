import logging
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.guardrails import get_guardrails_status
from app.core.redis import get_redis_client
from app.db.session import get_session

router = APIRouter(prefix="/health", tags=["health"])
logger = logging.getLogger(__name__)


@router.get("", summary="Database and cloud service readiness check")
@router.get("/ready", summary="Database and cloud service readiness check")
async def health_check(session: AsyncSession = Depends(get_session)) -> dict[str, str]:
    """Verify PostgreSQL connectivity and report cache/vector/guardrails status for cloud probes."""
    try:
        await session.execute(text("SELECT 1"))
    except Exception:
        logger.exception("Database readiness check failed")
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Database unavailable.",
        ) from None

    redis_status = "connected" if get_redis_client() is not None else "fallback_memory"
    guard_status = get_guardrails_status()
    return {
        "status": "ok",
        "check": "readiness",
        "database": "connected",
        "cache": redis_status,
        "vector_store": settings.active_vector_backend,
        "guardrails": "enabled" if guard_status["enabled"] else "disabled",
    }
