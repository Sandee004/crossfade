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
from fastapi import Depends, FastAPI, HTTPException, Query, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, RedirectResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles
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
    GOOGLE_CLIENT_ID,
    GOOGLE_CLIENT_SECRET,
    GOOGLE_REDIRECT_URI,
    SESSION_COOKIE_NAME,
    SESSION_SECRET,
    SPOTIFY_CLIENT_ID,
    SPOTIFY_CLIENT_SECRET,
    SPOTIFY_REDIRECT_URI,
    build_frontend,
)
import converter
from database import AsyncSessionLocal, Base, engine, get_db
from models import ConversionJob, JobTrack, OAuthToken
from schemas import (
    AuthProviderStatus,
    AuthStatusResponse,
    CandidateItem,
    ConvertRequest,
    ConvertResponse,
    ExportLink,
    ExportRequest,
    ExportResponse,
    JobDetailResponse,
    PreviewRequest,
    PreviewResponse,
    PreviewTrack,
    StreamTrackEvent,
    SwapRequest,
    SwapResponse,
)
import spotify_client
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


def _set_session_cookie(response: Response, session_id: str) -> None:
    response.set_cookie(
        key=SESSION_COOKIE_NAME,
        value=_sign_session_id(session_id),
        httponly=True,
        samesite="lax",
        max_age=60 * 60 * 24 * 30,
        path="/",
    )


def _prune_expired_oauth_states() -> None:
    cutoff = time.time() - _OAUTH_STATE_TTL_SEC
    expired = [k for k, v in _oauth_states.items() if v.get("created_at", 0) < cutoff]
    for k in expired:
        _oauth_states.pop(k, None)


def _safe_redirect_target(redirect_to: Optional[str], query_suffix: str) -> str:
    default_base = FRONTEND_URL.rstrip("/")
    candidate = (redirect_to or "").strip()
    if candidate:
        parsed = urlparse(candidate)
        frontend_host = urlparse(FRONTEND_URL).hostname
        if parsed.scheme in ("http", "https") and parsed.hostname in {
            "localhost",
            "127.0.0.1",
            frontend_host,
        }:
            base = candidate.rstrip("/")
        else:
            base = default_base
    else:
        base = default_base
    sep = "&" if "?" in base else "?"
    return f"{base}{sep}{query_suffix}"


@asynccontextmanager
async def lifespan(_app: FastAPI):
    build_frontend()
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    yield


app = FastAPI(
    title=f"{APP_NAME} API",
    description="Bi-directional Spotify <-> YouTube playlist conversion engine with deterministic scoring and SSE telemetry.",
    version=APP_VERSION,
    docs_url="/docs",
    redoc_url="/redoc",
    openapi_url="/openapi.json",
    lifespan=lifespan,
    swagger_ui_parameters={"persistAuthorization": True},
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:3000",
        "http://127.0.0.1:3000",
        "http://localhost:8000",
        "http://127.0.0.1:8000",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/health", tags=["system"])
def health_check():
    return {"status": "ok", "service": "crossfade-api"}


# ------------------------------
# Playlist Preview & Conversion Endpoints
# ------------------------------
@app.post("/api/preview", response_model=PreviewResponse, tags=["conversion"])
async def preview_playlist(
    payload: PreviewRequest,
    request: Request,
    db: AsyncSession = Depends(get_db),
):
    session_id = _get_session_id(request)
    try:
        playlist = await converter.fetch_playlist_preview(
            db,
            url=payload.url,
            direction=payload.direction,
            session_id=session_id,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except RuntimeError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc

    preview_tracks = [
        PreviewTrack(
            title=t["title"],
            artist=t.get("primary_artist") or "Unknown Artist",
            duration=t.get("duration") or "",
            duration_sec=t.get("duration_sec"),
        )
        for t in (playlist.get("tracks") or [])[:25]
    ]

    return PreviewResponse(
        title=playlist.get("title") or "Untitled Playlist",
        cover_url=playlist.get("cover_url"),
        track_count=playlist.get("track_count", len(playlist.get("tracks") or [])),
        direction=playlist["direction"],
        curator=playlist.get("curator"),
        source_url=playlist.get("source_url") or payload.url,
        tracks_preview=preview_tracks,
    )


@app.post("/api/convert", response_model=ConvertResponse, tags=["conversion"])
async def start_conversion(
    payload: ConvertRequest,
    request: Request,
    db: AsyncSession = Depends(get_db),
):
    session_id = _get_session_id(request)
    try:
        job = await converter.create_conversion_job(
            db,
            url=payload.url,
            direction=payload.direction,
            playlist_name=payload.playlist_name,
            session_id=session_id,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except RuntimeError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc

    task = asyncio.create_task(converter.run_conversion_job(job.job_id, session_id=session_id))
    converter.stream_broker.register_task(job.job_id, task)

    return ConvertResponse(
        job_id=job.job_id,
        status=job.status,  # type: ignore[arg-type]
        direction=job.direction,  # type: ignore[arg-type]
        playlist_name=job.playlist_name,
        cover_url=job.cover_url,
        total_tracks=job.total_tracks,
    )


@app.get("/api/convert/{job_id}", response_model=JobDetailResponse, tags=["conversion"])
async def get_conversion_job(
    job_id: str,
    db: AsyncSession = Depends(get_db),
):
    job = await db.get(ConversionJob, job_id)
    if job is None:
        raise HTTPException(status_code=404, detail="Conversion job not found.")

    tracks_stmt = select(JobTrack).where(JobTrack.job_id == job_id).order_by(JobTrack.track_index)
    tracks = list((await db.execute(tracks_stmt)).scalars().all())

    return JobDetailResponse(
        job_id=job.job_id,
        direction=job.direction,  # type: ignore[arg-type]
        source_url=job.source_url,
        playlist_name=job.playlist_name,
        cover_url=job.cover_url,
        status=job.status,  # type: ignore[arg-type]
        total_tracks=job.total_tracks,
        processed_tracks=job.processed_tracks,
        error_message=job.error_message,
        result_links=converter.parse_result_links(job.result_links_json),
        tracks=[converter.job_track_to_schema(t) for t in tracks],
    )


@app.post("/api/convert/{job_id}/resume", response_model=ConvertResponse, tags=["conversion"])
async def resume_conversion_job(
    job_id: str,
    request: Request,
    db: AsyncSession = Depends(get_db),
):
    """Resume an interrupted or failed conversion job from its next pending track."""
    job = await db.get(ConversionJob, job_id)
    if job is None:
        raise HTTPException(status_code=404, detail="Conversion job not found.")

    session_id = _get_session_id(request)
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
            task = asyncio.create_task(converter.run_conversion_job(job_id, session_id=session_id))
            converter.stream_broker.register_task(job_id, task)

    return ConvertResponse(
        job_id=job.job_id,
        status=job.status,  # type: ignore[arg-type]
        direction=job.direction,  # type: ignore[arg-type]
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
    """Update a flagged track's matched_id when the user picks a different candidate."""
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
        direction=job.direction,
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
        result_links=[ExportLink(**item) for item in links],
    )


@app.post("/api/convert/{job_id}/export", response_model=ExportResponse, tags=["conversion"])
async def export_conversion_job(
    job_id: str,
    payload: ExportRequest,
    request: Request,
    db: AsyncSession = Depends(get_db),
):
    """Return chunked Guest link(s) or write the playlist to the user's connected YouTube/Spotify account."""
    job = await db.get(ConversionJob, job_id)
    if job is None:
        raise HTTPException(status_code=404, detail="Conversion job not found.")

    tracks_stmt = select(JobTrack).where(JobTrack.job_id == job_id).order_by(JobTrack.track_index)
    tracks = list((await db.execute(tracks_stmt)).scalars().all())
    matched_ids = [t.matched_id for t in tracks if t.matched_id]
    if not matched_ids:
        raise HTTPException(status_code=400, detail="No matched tracks are available to export yet.")

    playlist_title = (payload.playlist_name or job.playlist_name or "Crossfade Playlist").strip()
    session_id = _get_session_id(request)

    if payload.mode == "guest":
        if job.direction != "spotify_to_yt":
            raise HTTPException(
                status_code=400,
                detail="Spotify does not support guest watch links. Connect your Spotify account to save this playlist.",
            )
        links = youtube_client.build_guest_watch_links(matched_ids)
        job.result_links_json = json.dumps(links)
        await db.commit()
        return ExportResponse(
            job_id=job.job_id,
            mode="guest",
            direction=job.direction,  # type: ignore[arg-type]
            playlist_name=playlist_title,
            total_exported=len(matched_ids),
            skipped_count=len(tracks) - len(matched_ids),
            playlist_url=links[0]["url"] if links else None,
            links=[ExportLink(**item) for item in links],
        )

    # Connected mode
    if job.direction == "spotify_to_yt":
        token_row = await converter.get_valid_provider_token(db, session_id, "google")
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
            "url": created["playlist_url"],
            "track_count": created["added_count"],
            "item_ids": matched_ids,
        }
        job.result_links_json = json.dumps([link_entry])
        await db.commit()
        return ExportResponse(
            job_id=job.job_id,
            mode="connected",
            direction=job.direction,  # type: ignore[arg-type]
            playlist_name=playlist_title,
            total_exported=created["added_count"],
            skipped_count=created.get("skipped_count", 0) + (len(tracks) - len(matched_ids)),
            playlist_url=created["playlist_url"],
            links=[ExportLink(**link_entry)],
        )

    # yt_to_spotify connected mode
    token_row = await converter.get_valid_provider_token(db, session_id, "spotify")
    if token_row is None:
        raise HTTPException(
            status_code=401,
            detail="Spotify account is not connected. Authorize via GET /auth/spotify first.",
        )
    try:
        created = await spotify_client.create_spotify_playlist(
            access_token=token_row.access_token,
            name=playlist_title,
            track_uris=matched_ids,
            public=payload.public,
        )
    except Exception as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc

    link_entry = {
        "part": 1,
        "url": created["playlist_url"],
        "track_count": created["added_count"],
        "item_ids": matched_ids,
    }
    job.result_links_json = json.dumps([link_entry])
    await db.commit()
    return ExportResponse(
        job_id=job.job_id,
        mode="connected",
        direction=job.direction,  # type: ignore[arg-type]
        playlist_name=playlist_title,
        total_exported=created["added_count"],
        skipped_count=created.get("skipped_count", 0) + (len(tracks) - len(matched_ids)),
        playlist_url=created["playlist_url"],
        links=[ExportLink(**link_entry)],
    )


# ------------------------------
# OAuth 2.0 Routes (/auth/google & /auth/spotify)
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

    stmt = select(OAuthToken).where(OAuthToken.session_id == session_id)
    tokens = {row.provider: row for row in (await db.execute(stmt)).scalars().all()}

    g_row = tokens.get("google")
    s_row = tokens.get("spotify")
    return AuthStatusResponse(
        google=AuthProviderStatus(
            connected=g_row is not None,
            configured=bool(GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET),
            account_id=g_row.account_id if g_row else None,
            account_name=g_row.account_name if g_row else None,
        ),
        spotify=AuthProviderStatus(
            connected=s_row is not None,
            configured=bool(SPOTIFY_CLIENT_ID and SPOTIFY_CLIENT_SECRET),
            account_id=s_row.account_id if s_row else None,
            account_name=s_row.account_name if s_row else None,
        ),
    )


@app.post("/auth/logout", tags=["auth"])
async def auth_logout(
    request: Request,
    provider: Optional[str] = Query(default=None, pattern="^(google|spotify)$"),
    db: AsyncSession = Depends(get_db),
):
    session_id = _get_session_id(request)
    if session_id:
        stmt = delete(OAuthToken).where(OAuthToken.session_id == session_id)
        if provider:
            stmt = stmt.where(OAuthToken.provider == provider)
        await db.execute(stmt)
        await db.commit()
    return {"status": "disconnected", "provider": provider or "all"}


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
    state = secrets.token_urlsafe(24)
    _oauth_states[state] = {
        "provider": "google",
        "session_id": session_id,
        "redirect_to": redirect_to or FRONTEND_URL,
        "created_at": time.time(),
    }

    params = {
        "client_id": GOOGLE_CLIENT_ID,
        "redirect_uri": GOOGLE_REDIRECT_URI,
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
    _set_session_cookie(redirect_resp, session_id)
    return redirect_resp


@app.get("/auth/google/callback", tags=["auth"])
async def auth_google_callback(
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
    if error or not code:
        return RedirectResponse(
            url=_safe_redirect_target(redirect_base, urlencode({"auth_error": error or "missing_code"})),
            status_code=302,
        )

    async with httpx.AsyncClient(timeout=20.0) as client:
        token_resp = await client.post(
            "https://oauth2.googleapis.com/token",
            data={
                "code": code,
                "client_id": GOOGLE_CLIENT_ID,
                "client_secret": GOOGLE_CLIENT_SECRET,
                "redirect_uri": GOOGLE_REDIRECT_URI,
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
        url=_safe_redirect_target(redirect_base, urlencode({"connected": "google"})),
        status_code=302,
    )
    _set_session_cookie(redirect_resp, session_id)
    return redirect_resp


@app.get("/auth/spotify", tags=["auth"])
async def auth_spotify_login(
    request: Request,
    redirect_to: Optional[str] = Query(default=None),
):
    if not SPOTIFY_CLIENT_ID or not SPOTIFY_CLIENT_SECRET:
        raise HTTPException(
            status_code=503,
            detail="Spotify OAuth is not configured. Set SPOTIFY_CLIENT_ID and SPOTIFY_CLIENT_SECRET.",
        )

    _prune_expired_oauth_states()
    session_id, _ = _get_or_create_session_id(request)
    state = secrets.token_urlsafe(24)
    _oauth_states[state] = {
        "provider": "spotify",
        "session_id": session_id,
        "redirect_to": redirect_to or FRONTEND_URL,
        "created_at": time.time(),
    }

    params = {
        "client_id": SPOTIFY_CLIENT_ID,
        "response_type": "code",
        "redirect_uri": SPOTIFY_REDIRECT_URI,
        "scope": "playlist-modify-public playlist-modify-private playlist-read-private",
        "state": state,
        "show_dialog": "false",
    }
    redirect_resp = RedirectResponse(
        url=f"https://accounts.spotify.com/authorize?{urlencode(params)}",
        status_code=302,
    )
    _set_session_cookie(redirect_resp, session_id)
    return redirect_resp


@app.get("/auth/spotify/callback", tags=["auth"])
async def auth_spotify_callback(
    code: Optional[str] = Query(default=None),
    state: Optional[str] = Query(default=None),
    error: Optional[str] = Query(default=None),
    db: AsyncSession = Depends(get_db),
):
    _prune_expired_oauth_states()
    state_entry = _oauth_states.pop(state, None) if state else None
    if state_entry is None or state_entry.get("provider") != "spotify":
        raise HTTPException(status_code=400, detail="Invalid or expired Spotify OAuth state.")

    redirect_base = state_entry.get("redirect_to") or FRONTEND_URL
    if error or not code:
        return RedirectResponse(
            url=_safe_redirect_target(redirect_base, urlencode({"auth_error": error or "missing_code"})),
            status_code=302,
        )

    async with httpx.AsyncClient(timeout=20.0) as client:
        token_resp = await client.post(
            "https://accounts.spotify.com/api/token",
            data={
                "grant_type": "authorization_code",
                "code": code,
                "redirect_uri": SPOTIFY_REDIRECT_URI,
            },
            auth=(SPOTIFY_CLIENT_ID, SPOTIFY_CLIENT_SECRET),
        )
    if token_resp.status_code != 200:
        raise HTTPException(status_code=502, detail=f"Spotify token exchange failed: {token_resp.text}")

    token_data = token_resp.json()
    access_token = token_data["access_token"]
    expires_in = int(token_data.get("expires_in", 3600))
    try:
        profile = await spotify_client.fetch_spotify_user_profile(access_token)
    except Exception:
        profile = {}

    session_id = state_entry["session_id"]
    stmt = select(OAuthToken).where(
        OAuthToken.session_id == session_id,
        OAuthToken.provider == "spotify",
    )
    row = (await db.execute(stmt)).scalar_one_or_none()
    if row is None:
        row = OAuthToken(session_id=session_id, provider="spotify", access_token=access_token)
        db.add(row)

    row.access_token = access_token
    if token_data.get("refresh_token"):
        row.refresh_token = token_data["refresh_token"]
    row.token_type = token_data.get("token_type")
    row.scope = token_data.get("scope")
    row.expires_at = datetime.now(timezone.utc) + timedelta(seconds=expires_in)
    row.account_id = profile.get("id")
    row.account_name = profile.get("display_name") or profile.get("id")
    await db.commit()

    redirect_resp = RedirectResponse(
        url=_safe_redirect_target(redirect_base, urlencode({"connected": "spotify"})),
        status_code=302,
    )
    _set_session_cookie(redirect_resp, session_id)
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
