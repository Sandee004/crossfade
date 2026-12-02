import asyncio
from typing import Any, Optional
from urllib.parse import parse_qs, urlparse

import httpx

from config import (
    GOOGLE_CLIENT_ID,
    GOOGLE_CLIENT_SECRET,
    YT_GUEST_CHUNK_SIZE,
    YT_SEARCH_CANDIDATES,
)
from scoring import extract_primary_artist, format_duration, parse_youtube_title

try:
    import yt_dlp
except ImportError:  # pragma: no cover - surfaced clearly at runtime if missing
    yt_dlp = None  # type: ignore[assignment]

_UNAVAILABLE_TITLES = {"[deleted video]", "[private video]", "deleted video", "private video"}


def validate_youtube_playlist_url(url: str) -> str:
    """Validate that the URL points to a YouTube playlist (or watch URL with list=)."""
    cleaned = (url or "").strip()
    parsed = urlparse(cleaned)
    host = (parsed.netloc or "").lower()
    if not any(domain in host for domain in ("youtube.com", "youtu.be")):
        raise ValueError("Invalid YouTube playlist URL.")

    params = parse_qs(parsed.query)
    if "list" not in params and "/playlist" not in parsed.path:
        raise ValueError("YouTube URL must reference a playlist (?list=...).")
    return cleaned


def _require_yt_dlp() -> Any:
    if yt_dlp is None:
        raise RuntimeError("yt-dlp is not installed. Run `pip install yt-dlp` in your backend environment.")
    return yt_dlp


def _pick_best_thumbnail(info: dict[str, Any]) -> Optional[str]:
    if info.get("thumbnail"):
        return info["thumbnail"]
    thumbnails = info.get("thumbnails") or []
    if thumbnails:
        best = thumbnails[-1]
        if isinstance(best, dict):
            return best.get("url")
    for entry in info.get("entries") or []:
        if not isinstance(entry, dict):
            continue
        if entry.get("thumbnail"):
            return entry["thumbnail"]
        entry_thumbs = entry.get("thumbnails") or []
        if entry_thumbs and isinstance(entry_thumbs[-1], dict):
            return entry_thumbs[-1].get("url")
        if entry.get("id"):
            return f"https://i.ytimg.com/vi/{entry['id']}/hqdefault.jpg"
    return None


def _extract_info_sync(target: str) -> dict[str, Any]:
    """Run yt-dlp metadata extraction without ever downloading media."""
    dlp = _require_yt_dlp()
    ydl_opts = {
        "extract_flat": True,
        "quiet": True,
        "no_warnings": True,
        "noplaylist": False,
        "skip_download": True,
    }
    with dlp.YoutubeDL(ydl_opts) as ydl:
        info = ydl.extract_info(target, download=False)
    return info or {}


async def extract_youtube_playlist(url: str) -> dict[str, Any]:
    """Extract YouTube playlist title, cover image, and flat track metadata via yt-dlp."""
    validated_url = validate_youtube_playlist_url(url)
    info = await asyncio.to_thread(_extract_info_sync, validated_url)

    raw_entries = list(info.get("entries") or [])
    tracks: list[dict[str, Any]] = []
    for entry in raw_entries:
        if not isinstance(entry, dict):
            continue
        video_id = entry.get("id")
        raw_title = (entry.get("title") or "").strip()
        if not video_id or not raw_title or raw_title.lower() in _UNAVAILABLE_TITLES:
            continue

        channel = (entry.get("channel") or entry.get("uploader") or "").strip()
        duration_val = entry.get("duration")
        duration_sec = int(duration_val) if isinstance(duration_val, (int, float)) and duration_val > 0 else None

        parsed_artist, parsed_title, search_query = parse_youtube_title(raw_title, channel)
        primary_artist = extract_primary_artist(parsed_artist)

        tracks.append(
            {
                "id": video_id,
                "raw_title": raw_title,
                "title": parsed_title or raw_title,
                "primary_artist": primary_artist,
                "all_artists": [parsed_artist] if parsed_artist else ([channel] if channel else []),
                "channel": channel,
                "search_query": search_query,
                "duration_sec": duration_sec,
                "duration": format_duration(duration_sec),
            }
        )

    if not tracks:
        raise RuntimeError("No playable videos found in this YouTube playlist (it may be private or empty).")

    return {
        "playlist_id": info.get("id") or "",
        "title": info.get("title") or "YouTube Playlist",
        "cover_url": _pick_best_thumbnail(info),
        "curator": info.get("uploader") or info.get("channel"),
        "source_url": validated_url,
        "track_count": len(tracks),
        "tracks": tracks,
    }


async def search_youtube_tracks(
    query: str,
    limit: int = YT_SEARCH_CANDIDATES,
) -> list[dict[str, Any]]:
    """Search YouTube via yt-dlp (`ytsearch{limit}:{query}`) without downloading videos."""
    cleaned_query = (query or "").strip()
    if not cleaned_query:
        return []

    info = await asyncio.to_thread(_extract_info_sync, f"ytsearch{limit}:{cleaned_query}")
    entries = list(info.get("entries") or [])

    candidates: list[dict[str, Any]] = []
    for entry in entries:
        if not isinstance(entry, dict):
            continue
        video_id = entry.get("id")
        title = (entry.get("title") or "").strip()
        if not video_id or not title:
            continue
        channel = (entry.get("channel") or entry.get("uploader") or "YouTube").strip()
        duration_val = entry.get("duration")
        duration_sec = int(duration_val) if isinstance(duration_val, (int, float)) and duration_val > 0 else None
        candidates.append(
            {
                "id": video_id,
                "title": title,
                "channel": channel,
                "artists": [channel] if channel else [],
                "duration_sec": duration_sec,
                "duration": format_duration(duration_sec),
                "url": f"https://www.youtube.com/watch?v={video_id}",
            }
        )
    return candidates


def build_guest_watch_links(
    video_ids: list[str],
    chunk_size: int = YT_GUEST_CHUNK_SIZE,
) -> list[dict[str, Any]]:
    """
    Build chunked YouTube guest watch_videos links (max 50 video IDs per URL).

    YouTube silently drops video IDs past ~50 in watch_videos?video_ids=.
    """
    clean_ids = [vid.strip() for vid in video_ids if vid and vid.strip()]
    links: list[dict[str, Any]] = []
    for part_idx, offset in enumerate(range(0, len(clean_ids), chunk_size), start=1):
        chunk = clean_ids[offset : offset + chunk_size]
        links.append(
            {
                "part": part_idx,
                "url": f"https://music.youtube.com/watch_videos?video_ids={','.join(chunk)}",
                "track_count": len(chunk),
                "item_ids": chunk,
            }
        )
    return links


async def refresh_google_token(refresh_token: str) -> dict[str, Any]:
    """Refresh an expired Google OAuth 2.0 access token."""
    if not GOOGLE_CLIENT_ID or not GOOGLE_CLIENT_SECRET:
        raise RuntimeError("Google OAuth credentials are not configured.")

    async with httpx.AsyncClient(timeout=20.0) as client:
        resp = await client.post(
            "https://oauth2.googleapis.com/token",
            data={
                "client_id": GOOGLE_CLIENT_ID,
                "client_secret": GOOGLE_CLIENT_SECRET,
                "refresh_token": refresh_token,
                "grant_type": "refresh_token",
            },
        )
        if resp.status_code != 200:
            raise RuntimeError(f"Failed to refresh Google token ({resp.status_code}): {resp.text}")
        return resp.json()


async def fetch_youtube_channel_profile(access_token: str) -> dict[str, Any]:
    """Fetch the authenticated user's primary YouTube channel ID and title."""
    async with httpx.AsyncClient(timeout=15.0) as client:
        resp = await client.get(
            "https://www.googleapis.com/youtube/v3/channels",
            headers={"Authorization": f"Bearer {access_token}"},
            params={"part": "snippet", "mine": "true"},
        )
        if resp.status_code != 200:
            return {}
        items = resp.json().get("items") or []
        if not items:
            return {}
        channel = items[0]
        return {
            "id": channel.get("id"),
            "title": (channel.get("snippet") or {}).get("title"),
        }


async def create_youtube_playlist(
    access_token: str,
    title: str,
    video_ids: list[str],
    privacy_status: str = "unlisted",
) -> dict[str, Any]:
    """
    Create a YouTube playlist via YouTube Data API v3 (`playlists.insert` + `playlistItems.insert`).
    """
    clean_ids = [vid.strip() for vid in video_ids if vid and vid.strip()]
    if not clean_ids:
        raise ValueError("No matched YouTube video IDs available to export.")

    headers = {
        "Authorization": f"Bearer {access_token}",
        "Content-Type": "application/json",
    }

    async with httpx.AsyncClient(timeout=25.0) as client:
        create_resp = await client.post(
            "https://www.googleapis.com/youtube/v3/playlists",
            headers=headers,
            params={"part": "snippet,status"},
            json={
                "snippet": {
                    "title": title,
                    "description": "Converted with Crossfade",
                },
                "status": {"privacyStatus": privacy_status},
            },
        )
        if create_resp.status_code not in (200, 201):
            raise RuntimeError(
                f"YouTube playlists.insert failed ({create_resp.status_code}): {create_resp.text}"
            )
        playlist_id = create_resp.json()["id"]

        added_count = 0
        skipped_count = 0
        for video_id in clean_ids:
            item_resp = await client.post(
                "https://www.googleapis.com/youtube/v3/playlistItems",
                headers=headers,
                params={"part": "snippet"},
                json={
                    "snippet": {
                        "playlistId": playlist_id,
                        "resourceId": {
                            "kind": "youtube#video",
                            "videoId": video_id,
                        },
                    }
                },
            )
            if item_resp.status_code in (200, 201):
                added_count += 1
            else:
                skipped_count += 1

    return {
        "playlist_id": playlist_id,
        "playlist_url": f"https://music.youtube.com/playlist?list={playlist_id}",
        "added_count": added_count,
        "skipped_count": skipped_count,
    }
