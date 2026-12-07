import asyncio
from typing import Any
from urllib.parse import parse_qs, urlparse

import httpx

from config import (
    GOOGLE_CLIENT_ID,
    GOOGLE_CLIENT_SECRET,
    YT_GUEST_CHUNK_SIZE,
    YT_SEARCH_CANDIDATES,
)
from scoring import format_duration

try:
    import yt_dlp
except ImportError:  # pragma: no cover - surfaced clearly at runtime if missing
    yt_dlp = None  # type: ignore[assignment]


def _require_yt_dlp() -> Any:
    if yt_dlp is None:
        raise RuntimeError("yt-dlp is not installed. Run `pip install yt-dlp` in your backend environment.")
    return yt_dlp


def _extract_info_sync(target: str) -> dict[str, Any]:
    """Run yt-dlp metadata search without ever downloading media."""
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
    Build chunked guest watch_videos links (max 50 IDs/link).
    Note: music.youtube.com ignores /watch_videos, so sync fallback defaults yt_music_url
    to youtube_url until build_guest_watch_links_async resolves the TL playlist ID.
    """
    clean_ids = [vid.strip() for vid in video_ids if vid and vid.strip()]
    links: list[dict[str, Any]] = []
    for part_idx, offset in enumerate(range(0, len(clean_ids), chunk_size), start=1):
        chunk = clean_ids[offset : offset + chunk_size]
        joined = ",".join(chunk)
        youtube_url = f"https://www.youtube.com/watch_videos?video_ids={joined}"
        fallback_ytm = (
            f"https://music.youtube.com/watch?v={chunk[0]}" if len(chunk) == 1 else youtube_url
        )
        links.append(
            {
                "part": part_idx,
                "url": fallback_ytm,
                "youtube_url": youtube_url,
                "yt_music_url": fallback_ytm,
                "track_count": len(chunk),
                "item_ids": chunk,
            }
        )
    return links


async def resolve_yt_music_watch_url(
    video_ids: list[str],
    client: httpx.AsyncClient | None = None,
) -> str:
    """
    Resolve YouTube's /watch_videos?video_ids=... 303 redirect into a real playable
    YouTube Music queue URL (https://music.youtube.com/watch?v=<first>&list=TLGG...).
    """
    clean_ids = [vid.strip() for vid in video_ids if vid and vid.strip()]
    if not clean_ids:
        return ""

    joined = ",".join(clean_ids)
    watch_videos_url = f"https://www.youtube.com/watch_videos?video_ids={joined}"
    try:
        if client is None:
            async with httpx.AsyncClient(timeout=6.0) as local_client:
                resp = await local_client.get(watch_videos_url, follow_redirects=False)
        else:
            resp = await client.get(watch_videos_url, follow_redirects=False)

        if resp.status_code in {301, 302, 303, 307, 308}:
            location = resp.headers.get("location", "")
            parsed = urlparse(location)
            qs = parse_qs(parsed.query)
            vid = (qs.get("v") or [clean_ids[0]])[0]
            list_id = (qs.get("list") or [""])[0]
            if vid and list_id:
                return f"https://music.youtube.com/watch?v={vid}&list={list_id}"
            if vid and len(clean_ids) == 1:
                return f"https://music.youtube.com/watch?v={vid}"
    except Exception:
        pass

    return f"https://music.youtube.com/watch?v={clean_ids[0]}" if len(clean_ids) == 1 else watch_videos_url


async def build_guest_watch_links_async(
    video_ids: list[str],
    chunk_size: int = YT_GUEST_CHUNK_SIZE,
) -> list[dict[str, Any]]:
    """Build chunked guest links and resolve each chunk into a playable YT Music watch+list URL."""
    links = build_guest_watch_links(video_ids, chunk_size=chunk_size)
    if not links:
        return links

    async with httpx.AsyncClient(timeout=6.0) as client:
        resolved_urls = await asyncio.gather(
            *(resolve_yt_music_watch_url(link["item_ids"], client=client) for link in links)
        )

    for link, resolved_url in zip(links, resolved_urls):
        if resolved_url:
            link["yt_music_url"] = resolved_url
            link["url"] = resolved_url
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
    """Create a YouTube playlist via YouTube Data API v3 (`playlists.insert` + `playlistItems.insert`)."""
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

    yt_music_url = f"https://music.youtube.com/playlist?list={playlist_id}"
    youtube_url = f"https://www.youtube.com/playlist?list={playlist_id}"
    return {
        "playlist_id": playlist_id,
        "playlist_url": yt_music_url,
        "youtube_url": youtube_url,
        "yt_music_url": yt_music_url,
        "added_count": added_count,
        "skipped_count": skipped_count,
    }
