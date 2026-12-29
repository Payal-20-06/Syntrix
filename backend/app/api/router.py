from fastapi import APIRouter

from app.api.routes import auth, chats, health, memory, papers, research, tools


api_router = APIRouter()
api_router.include_router(health.router)
api_router.include_router(auth.router)
api_router.include_router(chats.router)
api_router.include_router(memory.router)
api_router.include_router(papers.router)
api_router.include_router(research.router)
api_router.include_router(tools.router)
