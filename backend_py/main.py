import logging

import socketio
import uvicorn
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.config import get_settings
from app.routes import (
    auth_router,
    contacts_router,
    conversations_router,
    health_router,
    messages_router,
    users_router,
)
from app.security import SecurityAndRateLimitMiddleware
from app.sockets import create_socketio_server

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)

settings = get_settings()

fastapi_app = FastAPI(
    title="ChatSphere Python Main Backend",
    version="1.0.0",
    docs_url="/docs",
    redoc_url="/redoc",
)

fastapi_app.add_middleware(SecurityAndRateLimitMiddleware)
fastapi_app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

fastapi_app.include_router(health_router)
fastapi_app.include_router(auth_router)
fastapi_app.include_router(users_router)
fastapi_app.include_router(conversations_router)
fastapi_app.include_router(messages_router)
fastapi_app.include_router(contacts_router)

sio = create_socketio_server()
app = socketio.ASGIApp(sio, other_asgi_app=fastapi_app)

if __name__ == "__main__":
    uvicorn.run("main:app", host="0.0.0.0", port=settings.PORT, reload=False)
