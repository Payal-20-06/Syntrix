import logging
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.session import get_session

router = APIRouter(prefix="/health", tags=["health"])
logger = logging.getLogger(__name__)


@router.get("", summary="Database readiness check")
@router.get("/ready", summary="Database readiness check")
async def health_check(session: AsyncSession = Depends(get_session)) -> dict[str, str]:
    """Verify PostgreSQL connectivity for readiness probes."""
    try:
        await session.execute(text("SELECT 1"))
        return {"status": "ok", "check": "readiness", "database": "connected"}
    except Exception:
        logger.exception("Database readiness check failed")
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Database unavailable.",
        ) from None