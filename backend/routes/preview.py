import json

from fastapi import APIRouter, Depends, File, HTTPException, Request, UploadFile
from sqlalchemy.ext.asyncio import AsyncSession

from config import IMAGE_SCAN_RATE_LIMIT, MAX_IMAGE_BYTES
import converter
from database import get_db
from models import ImageCache
from schemas import (
    InputTrack,
    PreviewImageResponse,
    PreviewRequest,
    PreviewResponse,
)
import spotify_client
from utils import limiter
import vision_client

router = APIRouter(tags=["conversion"])


@router.post("/api/preview", response_model=PreviewResponse)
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


@router.post("/api/preview-image", response_model=PreviewImageResponse)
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
