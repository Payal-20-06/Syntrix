from fastapi import APIRouter

from app.api.routes import auth, chats, health, research, tools


api_router = APIRouter()
api_router.include_router(health.router)
api_router.include_router(auth.router)
api_router.include_router(chats.router)
api_router.include_router(research.router)
api_router.include_router(tools.router)
