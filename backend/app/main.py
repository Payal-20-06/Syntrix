from contextlib import asynccontextmanager
import logging
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.agent.nodes import clear_llm_cache
from app.api.router import api_router
from app.core.config import settings, validate_startup_security
from app.core.prefetcher import cancel_background_prefetch_tasks, warmup_popular_topics
from app.core.redis import close_redis_client
from app.core.vector_store import close_vector_store_resources
from app.db.session import engine

logger = logging.getLogger(__name__)


@asynccontextmanager
async def lifespan(app: FastAPI):
    validate_startup_security(settings)

    # Optional background warm-up on startup (disabled by default for fast/low-memory cloud cold starts)
    if settings.ENABLE_STARTUP_WARMUP:
        initial_topics = [
            "Retrieval Augmented Generation in AI",
            "Autonomous AI Research Agents",
            "Multi-agent LangGraph architectures",
        ]
        try:
            await warmup_popular_topics(initial_topics)
        except Exception:
            logger.exception("Could not schedule popular-topic cache warmup.")

    try:
        yield
    finally:
        # Cleanly cancel pending tasks and close all connection pools on shutdown
        await cancel_background_prefetch_tasks()
        clear_llm_cache()
        close_vector_store_resources()
        close_redis_client()
        await engine.dispose()


app = FastAPI(
    title=settings.APP_NAME,
    description="AI-powered academic research automation platform",
    version="1.0.0",
    lifespan=lifespan,
)


# CORS configuration
configured_origins = [
    origin.strip()
    for origin in settings.ALLOWED_ORIGINS.split(",")
    if origin.strip()
]
local_frontend_origins = (
    []
    if settings.is_production
    else [
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:5174",
        "http://127.0.0.1:5174",
        "http://localhost:5175",
        "http://127.0.0.1:5175",
    ]
)
# Keep local Vite origins when ALLOWED_ORIGINS is still the default localhost origin
if any("localhost" in o or "127.0.0.1" in o for o in configured_origins):
    local_frontend_origins = [
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:5174",
        "http://127.0.0.1:5174",
        "http://localhost:5175",
        "http://127.0.0.1:5175",
    ]

app.add_middleware(
    CORSMiddleware,
    allow_origins=list(dict.fromkeys(configured_origins + local_frontend_origins)),
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(api_router, prefix="/api")


@app.get("/")
async def root() -> dict[str, str]:
    return {"status": "ok", "service": "Syntrix AI Research Agent"}


@app.get("/health", summary="Process liveness probe")
async def health() -> dict[str, str]:
    """Lightweight liveness endpoint; does not query external dependencies."""
    return {"status": "healthy", "check": "liveness"}
