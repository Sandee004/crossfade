import asyncio
import hashlib
import hmac
import json
import os
import secrets
import sys
import time
import uuid
from contextlib import asynccontextmanager
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any, AsyncIterator, Optional
from urllib.parse import urlencode, urlparse

import httpx
from fastapi import Depends, FastAPI, File, HTTPException, Query, Request, Response, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse, RedirectResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles
from slowapi import Limiter
from slowapi.errors import RateLimitExceeded
from slowapi.util import get_remote_address
from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

_BACKEND_DIR = str(Path(__file__).resolve().parent)
if _BACKEND_DIR not in sys.path:
    sys.path.insert(0, _BACKEND_DIR)

from config import (
    APP_NAME,
    APP_VERSION,
    DIST_DIR,
    FRONTEND_URL,
    GEMINI_API_KEY,
    GOOGLE_CLIENT_ID,
    GOOGLE_CLIENT_SECRET,
    GOOGLE_REDIRECT_URI,
    IMAGE_SCAN_RATE_LIMIT,
    MAX_IMAGE_BYTES,
    SESSION_COOKIE_NAME,
    SESSION_SECRET,
    build_frontend,
)
import converter
from database import AsyncSessionLocal, get_db, init_db_schema
from models import ConversionJob, ImageCache, JobTrack, OAuthToken
from schemas import (
    AuthProviderStatus,
    AuthStatusResponse,
    ConvertRequest,
    ConvertResponse,
    ExportLink,
    ExportRequest,
    ExportResponse,
    InputTrack,
    JobDetailResponse,
    PreviewImageResponse,
    PreviewRequest,
    PreviewResponse,
    StreamTrackEvent,
    SwapRequest,
    SwapResponse,
)
import spotify_client
import vision_client
import youtube_client

# In-memory CSRF state store for OAuth redirects: state -> metadata
_oauth_states: dict[str, dict[str, Any]] = {}
_OAUTH_STATE_TTL_SEC = 600


def _sign_session_id(session_id: str) -> str:
    sig = hmac.new(SESSION_SECRET.encode("utf-8"), session_id.encode("utf-8"), hashlib.sha256).hexdigest()
    return f"{session_id}.{sig}"


def _verify_session_cookie(cookie_value: Optional[str]) -> Optional[str]:
    if not cookie_value or "." not in cookie_value:
        return None
    session_id, sig = cookie_value.rsplit(".", 1)
    expected = hmac.new(SESSION_SECRET.encode("utf-8"), session_id.encode("utf-8"), hashlib.sha256).hexdigest()
    if hmac.compare_digest(sig, expected):
        return session_id
    return None


def _get_session_id(request: Request) -> Optional[str]:
    cookie_val = request.cookies.get(SESSION_COOKIE_NAME)
    verified = _verify_session_cookie(cookie_val)
    if verified:
        return verified
    header_sid = request.headers.get("X-Session-Id")
    return header_sid.strip() if header_sid and header_sid.strip() else None


def _get_or_create_session_id(request: Request) -> tuple[str, bool]:
    existing = _get_session_id(request)
    if existing:
        return existing, False
    return str(uuid.uuid4()), True


def _is_https_request(request: Optional[Request]) -> bool:
    if request is None:
        return False
    proto = request.headers.get("x-forwarded-proto", request.url.scheme)
    return proto.split(",")[0].strip().lower() == "https"


def _set_session_cookie(
    response: Response, session_id: str, request: Optional[Request] = None
) -> None:
    response.set_cookie(
        key=SESSION_COOKIE_NAME,
        value=_sign_session_id(session_id),
        httponly=True,
        samesite="lax",
        secure=_is_https_request(request),
        max_age=60 * 60 * 24 * 30,
        path="/",
    )


def _resolve_google_redirect_uri(request: Request) -> str:
    if GOOGLE_REDIRECT_URI:
        return GOOGLE_REDIRECT_URI
    proto = request.headers.get("x-forwarded-proto", request.url.scheme).split(",")[0].strip()
    host = (
        request.headers.get("x-forwarded-host")
        or request.headers.get("host")
        or request.url.netloc
    )
    return f"{proto}://{host}/auth/google/callback"


def _prune_expired_oauth_states() -> None:
    cutoff = time.time() - _OAUTH_STATE_TTL_SEC
    expired = [k for k, v in _oauth_states.items() if v.get("created_at", 0) < cutoff]
    for k in expired:
        _oauth_states.pop(k, None)


def _safe_redirect_target(
    redirect_to: Optional[str],
    query_suffix: str,
    request: Optional[Request] = None,
) -> str:
    default_base = FRONTEND_URL.rstrip("/")
    candidate = (redirect_to or "").strip()
    if candidate:
        parsed = urlparse(candidate)
        allowed_hosts = {
            "localhost",
            "127.0.0.1",
            urlparse(FRONTEND_URL).hostname,
            os.getenv("VERCEL_URL"),
            os.getenv("VERCEL_PROJECT_PRODUCTION_URL"),
        }
        if request is not None:
            req_host = (
                request.headers.get("x-forwarded-host") or request.headers.get("host") or ""
            ).split(":")[0]
            if req_host:
                allowed_hosts.add(req_host)
        if parsed.scheme in ("http", "https") and parsed.hostname in allowed_hosts:
            base = candidate.rstrip("/")
        else:
            base = default_base
    else:
        base = default_base
    sep = "&" if "?" in base else "?"
    return f"{base}{sep}{query_suffix}"


def _job_to_detail(job: ConversionJob, tracks: list[JobTrack]) -> JobDetailResponse:
    return JobDetailResponse(
        job_id=job.job_id,
        source_type=job.source_type,  # type: ignore[arg-type]
        source_url=job.source_url,
        playlist_name=job.playlist_name,
        cover_url=job.cover_url,
        status=job.status,  # type: ignore[arg-type]
        total_tracks=job.total_tracks,
        processed_tracks=job.processed_tracks,
        created_at=job.created_at.isoformat() if job.created_at else None,
        error_message=job.error_message,
        result_links=converter.parse_result_links(job.result_links_json),
        tracks=[converter.job_track_to_schema(t) for t in tracks],
    )


def _get_client_ip(request: Request) -> str:
    forwarded = request.headers.get("X-Forwarded-For")
    if forwarded:
        first = forwarded.split(",")[0].strip()
        if first:
            return first
    return get_remote_address(request)


limiter = Limiter(key_func=_get_client_ip)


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


# ------------------------------
# Preview & Screenshot Extraction Endpoints
# ------------------------------
@app.post("/api/preview", response_model=PreviewResponse, tags=["conversion"])
async def preview_spotify_playlist(payload: PreviewRequest):
    """Parse a public Spotify playlist URL via embed page (no Spotify API key required)."""
    try:
        playlist = await spotify_client.fetch_spotify_playlist(payload.url)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except RuntimeError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc

    tracks = [
        InputTrack(
            title=t["title"],
            artist=t.get("artist") or t.get("primary_artist") or "",
            all_artists=t.get("all_artists") or [],
            duration=t.get("duration") or "",
            duration_sec=t.get("duration_sec"),
        )
        for t in (playlist.get("tracks") or [])
    ]

    return PreviewResponse(
        title=playlist.get("title") or "Spotify Playlist",
        cover_url=playlist.get("cover_url"),
        track_count=len(tracks),
        curator=playlist.get("curator"),
        source_url=playlist.get("source_url") or payload.url,
        tracks=tracks,
    )


@app.post("/api/preview-image", response_model=PreviewImageResponse, tags=["conversion"])
@limiter.limit(IMAGE_SCAN_RATE_LIMIT)
async def preview_recap_screenshot(
    request: Request,
    file: UploadFile = File(...),
    db: AsyncSession = Depends(get_db),
):
    """
    Extract {title, artist} pairs from a screenshot using:
    1) Per-IP rate limit (5/hour via slowapi)
    2) SHA-256 SQLite image cache
    3) Pillow resize (<=1024px wide) + Vision AI chain (Gemini -> OpenRouter -> Groq -> Cloudflare)
    """
    image_bytes = await file.read(MAX_IMAGE_BYTES + 1)
    if len(image_bytes) > MAX_IMAGE_BYTES:
        raise HTTPException(status_code=413, detail="Screenshot exceeds the 5 MB size limit.")
    if not image_bytes:
        raise HTTPException(status_code=400, detail="Uploaded image file is empty.")

    image_hash = vision_client.compute_image_hash(image_bytes)
    cached = await db.get(ImageCache, image_hash)
    if cached is not None:
        raw_tracks = converter._parse_json_list(cached.tracks_json)
        cached_tracks = [
            InputTrack(**t) for t in raw_tracks if isinstance(t, dict) and t.get("title")
        ]
        if cached_tracks:
            return PreviewImageResponse(
                playlist_title=cached.playlist_title,
                track_count=len(cached_tracks),
                provider=cached.provider,
                cached=True,
                tracks=cached_tracks,
            )

    try:
        extracted = await vision_client.extract_tracks_from_screenshot(image_bytes=image_bytes)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except vision_client.AllVisionProvidersFailedError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    except RuntimeError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc

    tracks = [
        InputTrack(
            title=t["title"],
            artist=t.get("artist") or "",
            all_artists=t.get("all_artists") or [],
            duration="",
            duration_sec=None,
        )
        for t in extracted.get("tracks") or []
    ]

    playlist_title = extracted.get("playlist_title") or "Wrapped / Recap Mix"
    provider_used = extracted.get("provider") or "gemini"

    db.add(
        ImageCache(
            image_hash=image_hash,
            playlist_title=playlist_title,
            tracks_json=json.dumps([t.model_dump() for t in tracks]),
            provider=provider_used,
        )
    )
    await db.commit()

    return PreviewImageResponse(
        playlist_title=playlist_title,
        track_count=len(tracks),
        provider=provider_used,
        cached=False,
        tracks=tracks,
    )


# ------------------------------
# Conversion, Streaming, Swap & Export Endpoints
# ------------------------------
@app.post("/api/convert", response_model=ConvertResponse, tags=["conversion"])
async def start_conversion(
    payload: ConvertRequest,
    db: AsyncSession = Depends(get_db),
):
    """Create a conversion job from a Spotify URL or an edited screenshot track list."""
    try:
        job = await converter.create_conversion_job(db, payload)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except RuntimeError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc

    task = asyncio.create_task(converter.run_conversion_job(job.job_id))
    converter.stream_broker.register_task(job.job_id, task)

    return ConvertResponse(
        job_id=job.job_id,
        status=job.status,  # type: ignore[arg-type]
        source_type=job.source_type,  # type: ignore[arg-type]
        playlist_name=job.playlist_name,
        cover_url=job.cover_url,
        total_tracks=job.total_tracks,
    )


@app.get("/api/jobs", response_model=list[JobDetailResponse], tags=["conversion"])
async def list_conversion_jobs(
    limit: int = Query(default=25, ge=1, le=100),
    db: AsyncSession = Depends(get_db),
):
    """Return persisted conversion jobs ordered newest first for the Archive view."""
    jobs_stmt = select(ConversionJob).order_by(ConversionJob.created_at.desc()).limit(limit)
    jobs = list((await db.execute(jobs_stmt)).scalars().all())
    if not jobs:
        return []

    job_ids = [j.job_id for j in jobs]
    tracks_stmt = (
        select(JobTrack)
        .where(JobTrack.job_id.in_(job_ids))
        .order_by(JobTrack.job_id, JobTrack.track_index)
    )
    all_tracks = list((await db.execute(tracks_stmt)).scalars().all())
    tracks_by_job: dict[str, list[JobTrack]] = {}
    for tr in all_tracks:
        tracks_by_job.setdefault(tr.job_id, []).append(tr)

    for job in jobs:
        await converter.refresh_stale_guest_links_if_needed(db, job)

    return [_job_to_detail(job, tracks_by_job.get(job.job_id, [])) for job in jobs]


@app.get("/api/convert/{job_id}", response_model=JobDetailResponse, tags=["conversion"])
async def get_conversion_job(
    job_id: str,
    db: AsyncSession = Depends(get_db),
):
    job = await db.get(ConversionJob, job_id)
    if job is None:
        raise HTTPException(status_code=404, detail="Conversion job not found.")

    await converter.refresh_stale_guest_links_if_needed(db, job)
    tracks_stmt = select(JobTrack).where(JobTrack.job_id == job_id).order_by(JobTrack.track_index)
    tracks = list((await db.execute(tracks_stmt)).scalars().all())
    return _job_to_detail(job, tracks)


@app.post("/api/convert/{job_id}/resume", response_model=ConvertResponse, tags=["conversion"])
async def resume_conversion_job(
    job_id: str,
    db: AsyncSession = Depends(get_db),
):
    """Resume an interrupted or failed conversion job from its next pending track."""
    job = await db.get(ConversionJob, job_id)
    if job is None:
        raise HTTPException(status_code=404, detail="Conversion job not found.")

    if not converter.stream_broker.is_running(job_id) and job.status != "completed":
        pending_stmt = select(JobTrack).where(
            JobTrack.job_id == job_id,
            JobTrack.status == "pending",
        )
        has_pending = (await db.execute(pending_stmt)).first() is not None
        if has_pending:
            job.status = "running"
            job.error_message = None
            await db.commit()
            await db.refresh(job)
            task = asyncio.create_task(converter.run_conversion_job(job_id))
            converter.stream_broker.register_task(job_id, task)

    return ConvertResponse(
        job_id=job.job_id,
        status=job.status,  # type: ignore[arg-type]
        source_type=job.source_type,  # type: ignore[arg-type]
        playlist_name=job.playlist_name,
        cover_url=job.cover_url,
        total_tracks=job.total_tracks,
    )


@app.get("/api/convert/{job_id}/stream", tags=["conversion"])
async def stream_conversion_progress(job_id: str):
    """SSE stream emitting live track matching telemetry for the circular progress ring."""
    async with AsyncSessionLocal() as check_db:
        job = await check_db.get(ConversionJob, job_id)
        if job is None:
            raise HTTPException(status_code=404, detail="Conversion job not found.")

    async def event_generator() -> AsyncIterator[str]:
        queue = converter.stream_broker.subscribe(job_id)
        last_sent_index = -1
        try:
            async with AsyncSessionLocal() as snap_db:
                snap_job = await snap_db.get(ConversionJob, job_id)
                if snap_job is None:
                    return

                stmt = (
                    select(JobTrack)
                    .where(JobTrack.job_id == job_id, JobTrack.status != "pending")
                    .order_by(JobTrack.track_index)
                )
                processed_rows = list((await snap_db.execute(stmt)).scalars().all())
                total = snap_job.total_tracks

                for idx, row in enumerate(processed_rows, start=1):
                    track_schema = converter.job_track_to_schema(row)
                    payload = StreamTrackEvent(
                        event="track",
                        processed=idx,
                        total=total,
                        track_index=row.track_index,
                        track_id=row.id,
                        title=row.source_title,
                        artist=row.source_artist,
                        duration=track_schema.duration,
                        matched_id=row.matched_id,
                        confidence=row.confidence,
                        status=row.status,
                        needs_review=row.status == "needs_review",
                        candidates=track_schema.candidates,
                    ).model_dump()
                    last_sent_index = max(last_sent_index, row.track_index)
                    yield f"data: {json.dumps(payload)}\n\n"

                if snap_job.status == "completed" and not converter.stream_broker.is_running(job_id):
                    complete_payload = StreamTrackEvent(
                        event="complete",
                        processed=snap_job.processed_tracks,
                        total=snap_job.total_tracks,
                        status="completed",
                        result_links=converter.parse_result_links(snap_job.result_links_json),
                    ).model_dump()
                    yield f"data: {json.dumps(complete_payload)}\n\n"
                    return

                if snap_job.status == "failed" and not converter.stream_broker.is_running(job_id):
                    err_payload = StreamTrackEvent(
                        event="error",
                        processed=snap_job.processed_tracks,
                        total=snap_job.total_tracks,
                        status="failed",
                        error=snap_job.error_message or "Conversion failed.",
                    ).model_dump()
                    yield f"data: {json.dumps(err_payload)}\n\n"
                    return

            while True:
                try:
                    event_data = await asyncio.wait_for(queue.get(), timeout=15.0)
                except asyncio.TimeoutError:
                    yield ": keep-alive\n\n"
                    continue

                evt_type = event_data.get("event")
                track_idx = event_data.get("track_index")
                if evt_type == "track" and track_idx is not None:
                    if track_idx <= last_sent_index:
                        continue
                    last_sent_index = track_idx

                yield f"data: {json.dumps(event_data)}\n\n"
                if evt_type in ("complete", "error"):
                    break
        finally:
            converter.stream_broker.unsubscribe(job_id, queue)

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )


@app.post("/api/convert/{job_id}/swap", response_model=SwapResponse, tags=["conversion"])
async def swap_track_match(
    job_id: str,
    payload: SwapRequest,
    db: AsyncSession = Depends(get_db),
):
    """Replace a flagged track's matched_id with a user-selected candidate and refresh Guest links."""
    job = await db.get(ConversionJob, job_id)
    if job is None:
        raise HTTPException(status_code=404, detail="Conversion job not found.")

    if payload.track_id is None and payload.track_index is None:
        raise HTTPException(status_code=400, detail="Provide either track_id or track_index.")

    if payload.track_id is not None:
        stmt = select(JobTrack).where(JobTrack.job_id == job_id, JobTrack.id == payload.track_id)
    else:
        stmt = select(JobTrack).where(JobTrack.job_id == job_id, JobTrack.track_index == payload.track_index)

    track = (await db.execute(stmt)).scalar_one_or_none()
    if track is None:
        raise HTTPException(status_code=404, detail="Track not found for this conversion job.")

    candidates = converter._parse_json_list(track.candidates_json)
    selected_cand = next(
        (c for c in candidates if isinstance(c, dict) and c.get("id") == payload.matched_id),
        None,
    )
    new_confidence = float(selected_cand["score"]) if selected_cand and "score" in selected_cand else 1.0
    new_confidence = round(max(new_confidence, 0.96), 4)

    track.matched_id = payload.matched_id
    track.confidence = new_confidence
    track.status = "matched"

    await converter.update_track_cache_from_swap(
        db,
        track=track,
        matched_id=payload.matched_id,
        matched_candidate=selected_cand,
    )
    await db.commit()
    await db.refresh(track)

    links = await converter.recompute_job_result_links(db, job)

    return SwapResponse(
        job_id=job_id,
        track_id=track.id,
        track_index=track.track_index,
        matched_id=track.matched_id or payload.matched_id,
        confidence=track.confidence or new_confidence,
        status=track.status,  # type: ignore[arg-type]
        result_links=converter.parse_result_links(json.dumps(links)),
    )


@app.post("/api/convert/{job_id}/export", response_model=ExportResponse, tags=["conversion"])
async def export_conversion_job(
    job_id: str,
    payload: ExportRequest,
    request: Request,
    db: AsyncSession = Depends(get_db),
):
    """Return chunked Guest links (YouTube & YT Music) OR save playlist via Google OAuth."""
    job = await db.get(ConversionJob, job_id)
    if job is None:
        raise HTTPException(status_code=404, detail="Conversion job not found.")

    tracks_stmt = select(JobTrack).where(JobTrack.job_id == job_id).order_by(JobTrack.track_index)
    tracks = list((await db.execute(tracks_stmt)).scalars().all())
    matched_ids = [t.matched_id for t in tracks if t.matched_id]
    if not matched_ids:
        raise HTTPException(status_code=400, detail="No matched tracks are available to export yet.")

    playlist_title = (payload.playlist_name or job.playlist_name or "Crossfade Playlist").strip()

    if payload.mode == "guest":
        links = await youtube_client.build_guest_watch_links_async(matched_ids)
        job.result_links_json = json.dumps(links)
        await db.commit()
        return ExportResponse(
            job_id=job.job_id,
            mode="guest",
            playlist_name=playlist_title,
            total_exported=len(matched_ids),
            skipped_count=len(tracks) - len(matched_ids),
            playlist_url=links[0]["yt_music_url"] if links else None,
            youtube_url=links[0]["youtube_url"] if links else None,
            yt_music_url=links[0]["yt_music_url"] if links else None,
            links=converter.parse_result_links(json.dumps(links)),
        )

    # Connected Mode via Google OAuth 2.0 + YouTube Data API v3
    session_id = _get_session_id(request)
    token_row = await converter.get_valid_google_token(db, session_id)
    if token_row is None:
        raise HTTPException(
            status_code=401,
            detail="Google account is not connected. Authorize via GET /auth/google first.",
        )

    privacy = "public" if payload.public else "unlisted"
    try:
        created = await youtube_client.create_youtube_playlist(
            access_token=token_row.access_token,
            title=playlist_title,
            video_ids=matched_ids,
            privacy_status=privacy,
        )
    except Exception as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc

    link_entry = {
        "part": 1,
        "url": created["yt_music_url"],
        "youtube_url": created["youtube_url"],
        "yt_music_url": created["yt_music_url"],
        "track_count": created["added_count"],
        "item_ids": matched_ids,
    }
    job.result_links_json = json.dumps([link_entry])
    await db.commit()

    return ExportResponse(
        job_id=job.job_id,
        mode="connected",
        playlist_name=playlist_title,
        total_exported=created["added_count"],
        skipped_count=created.get("skipped_count", 0) + (len(tracks) - len(matched_ids)),
        playlist_url=created["yt_music_url"],
        youtube_url=created["youtube_url"],
        yt_music_url=created["yt_music_url"],
        links=[ExportLink(**link_entry)],
    )


# ------------------------------
# Google OAuth 2.0 Routes (/auth/google & /auth/google/callback)
# ------------------------------
@app.get("/auth/status", response_model=AuthStatusResponse, tags=["auth"])
async def auth_status(
    request: Request,
    response: Response,
    db: AsyncSession = Depends(get_db),
):
    session_id, is_new = _get_or_create_session_id(request)
    if is_new:
        _set_session_cookie(response, session_id)

    stmt = select(OAuthToken).where(
        OAuthToken.session_id == session_id,
        OAuthToken.provider == "google",
    )
    g_row = (await db.execute(stmt)).scalar_one_or_none()
    return AuthStatusResponse(
        google=AuthProviderStatus(
            connected=g_row is not None,
            configured=bool(GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET),
            account_id=g_row.account_id if g_row else None,
            account_name=g_row.account_name if g_row else None,
        ),
        gemini_configured=bool(GEMINI_API_KEY),
        ai_providers=vision_client.configured_vision_providers(),
    )


@app.post("/auth/logout", tags=["auth"])
async def auth_logout(
    request: Request,
    db: AsyncSession = Depends(get_db),
):
    session_id = _get_session_id(request)
    if session_id:
        stmt = delete(OAuthToken).where(
            OAuthToken.session_id == session_id,
            OAuthToken.provider == "google",
        )
        await db.execute(stmt)
        await db.commit()
    return {"status": "disconnected", "provider": "google"}


@app.get("/auth/google", tags=["auth"])
async def auth_google_login(
    request: Request,
    redirect_to: Optional[str] = Query(default=None),
):
    if not GOOGLE_CLIENT_ID or not GOOGLE_CLIENT_SECRET:
        raise HTTPException(
            status_code=503,
            detail="Google OAuth is not configured. Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET.",
        )

    _prune_expired_oauth_states()
    session_id, _ = _get_or_create_session_id(request)
    callback_uri = _resolve_google_redirect_uri(request)
    state = secrets.token_urlsafe(24)
    _oauth_states[state] = {
        "provider": "google",
        "session_id": session_id,
        "redirect_to": redirect_to or FRONTEND_URL,
        "redirect_uri": callback_uri,
        "created_at": time.time(),
    }

    params = {
        "client_id": GOOGLE_CLIENT_ID,
        "redirect_uri": callback_uri,
        "response_type": "code",
        "scope": "https://www.googleapis.com/auth/youtube",
        "access_type": "offline",
        "include_granted_scopes": "true",
        "prompt": "consent",
        "state": state,
    }
    redirect_resp = RedirectResponse(
        url=f"https://accounts.google.com/o/oauth2/v2/auth?{urlencode(params)}",
        status_code=302,
    )
    _set_session_cookie(redirect_resp, session_id, request)
    return redirect_resp


@app.get("/auth/google/callback", tags=["auth"])
async def auth_google_callback(
    request: Request,
    code: Optional[str] = Query(default=None),
    state: Optional[str] = Query(default=None),
    error: Optional[str] = Query(default=None),
    db: AsyncSession = Depends(get_db),
):
    _prune_expired_oauth_states()
    state_entry = _oauth_states.pop(state, None) if state else None
    if state_entry is None or state_entry.get("provider") != "google":
        raise HTTPException(status_code=400, detail="Invalid or expired Google OAuth state.")

    redirect_base = state_entry.get("redirect_to") or FRONTEND_URL
    callback_uri = state_entry.get("redirect_uri") or _resolve_google_redirect_uri(request)
    if error or not code:
        return RedirectResponse(
            url=_safe_redirect_target(
                redirect_base, urlencode({"auth_error": error or "missing_code"}), request
            ),
            status_code=302,
        )

    async with httpx.AsyncClient(timeout=20.0) as client:
        token_resp = await client.post(
            "https://oauth2.googleapis.com/token",
            data={
                "code": code,
                "client_id": GOOGLE_CLIENT_ID,
                "client_secret": GOOGLE_CLIENT_SECRET,
                "redirect_uri": callback_uri,
                "grant_type": "authorization_code",
            },
        )
    if token_resp.status_code != 200:
        raise HTTPException(status_code=502, detail=f"Google token exchange failed: {token_resp.text}")

    token_data = token_resp.json()
    access_token = token_data["access_token"]
    expires_in = int(token_data.get("expires_in", 3600))
    channel_info = await youtube_client.fetch_youtube_channel_profile(access_token)

    session_id = state_entry["session_id"]
    stmt = select(OAuthToken).where(
        OAuthToken.session_id == session_id,
        OAuthToken.provider == "google",
    )
    row = (await db.execute(stmt)).scalar_one_or_none()
    if row is None:
        row = OAuthToken(session_id=session_id, provider="google", access_token=access_token)
        db.add(row)

    row.access_token = access_token
    if token_data.get("refresh_token"):
        row.refresh_token = token_data["refresh_token"]
    row.token_type = token_data.get("token_type")
    row.scope = token_data.get("scope")
    row.expires_at = datetime.now(timezone.utc) + timedelta(seconds=expires_in)
    row.account_id = channel_info.get("id")
    row.account_name = channel_info.get("title")
    await db.commit()

    redirect_resp = RedirectResponse(
        url=_safe_redirect_target(redirect_base, urlencode({"connected": "google"}), request),
        status_code=302,
    )
    _set_session_cookie(redirect_resp, session_id, request)
    return redirect_resp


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
