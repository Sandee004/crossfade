from contextlib import asynccontextmanager
import os
from pathlib import Path
import sys

from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from slowapi.errors import RateLimitExceeded

_BACKEND_DIR = str(Path(__file__).resolve().parent)
if _BACKEND_DIR not in sys.path:
    sys.path.insert(0, _BACKEND_DIR)

from config import (
    APP_NAME,
    APP_VERSION,
    DIST_DIR,
    FRONTEND_URL,
    GOOGLE_CLIENT_ID,
    GOOGLE_CLIENT_SECRET,
    IMAGE_SCAN_RATE_LIMIT,
    build_frontend,
)
from database import init_db_schema
from routes.auth import router as auth_router
from routes.conversion import router as conversion_router
from routes.preview import router as preview_router
from utils import limiter

__all__ = ["app", "limiter", "GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET"]


@asynccontextmanager
async def lifespan(_app: FastAPI):
    build_frontend()
    await init_db_schema()
    yield


app = FastAPI(
    title=f"{APP_NAME} API",
    description="Spotify Embed & Wrapped Screenshot to YouTube / YouTube Music playlist engine.",
    version=APP_VERSION,
    docs_url="/docs",
    redoc_url="/redoc",
    openapi_url="/openapi.json",
    lifespan=lifespan,
    swagger_ui_parameters={"persistAuthorization": True},
)
app.state.limiter = limiter


@app.exception_handler(RateLimitExceeded)
async def _rate_limit_handler(_request: Request, _exc: RateLimitExceeded):
    return JSONResponse(
        status_code=429,
        content={
            "detail": f"Screenshot AI limit reached ({IMAGE_SCAN_RATE_LIMIT} per IP). Using local browser OCR instead."
        },
    )


_cors_origins = [
    "http://localhost:5173",
    "http://127.0.0.1:5173",
    "http://localhost:3000",
    "http://127.0.0.1:3000",
    "http://localhost:8000",
    "http://127.0.0.1:8000",
]
if FRONTEND_URL and FRONTEND_URL.rstrip("/") not in _cors_origins:
    _cors_origins.append(FRONTEND_URL.rstrip("/"))

app.add_middleware(
    CORSMiddleware,
    allow_origins=_cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/health", tags=["system"])
def health_check():
    return {"status": "ok", "service": "crossfade-api", "version": APP_VERSION}


app.include_router(preview_router)
app.include_router(conversion_router)
app.include_router(auth_router)


# ------------------------------
# Static Files & React SPA Fallback (Must remain at bottom)
# ------------------------------
assets_path = os.path.join(DIST_DIR, "assets")
if os.path.exists(assets_path):
    app.mount("/assets", StaticFiles(directory=assets_path), name="assets")


@app.get("/favicon.ico", include_in_schema=False)
async def favicon():
    file_path = os.path.join(DIST_DIR, "favicon.ico")
    if os.path.exists(file_path):
        return FileResponse(file_path)
    index_path = os.path.join(DIST_DIR, "index.html")
    if os.path.exists(index_path):
        return FileResponse(index_path)
    return {"error": "Favicon not found"}


@app.get("/{full_path:path}", include_in_schema=False)
async def serve_react(full_path: str):
    if full_path.startswith(("api/", "auth/")):
        raise HTTPException(status_code=404, detail="Endpoint not found.")

    potential_file = os.path.join(DIST_DIR, full_path)
    if full_path and os.path.isfile(potential_file):
        return FileResponse(potential_file)

    index_path = os.path.join(DIST_DIR, "index.html")
    if os.path.exists(index_path):
        return FileResponse(index_path)

    return {
        "status": "ready",
        "detail": "API online. Connect your frontend client or view /docs.",
    }


# To run: uvicorn main:app --host 127.0.0.1 --port 8000 --reload
