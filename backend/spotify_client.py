import html
import json
import re
from typing import Any

import httpx

from scoring import extract_primary_artist, format_duration

_SPOTIFY_URL_RE = re.compile(
    r"(?:https?://open\.spotify\.com/(?:intl-[a-z-]+/)?playlist/|spotify:playlist:)([A-Za-z0-9]+)"
)
_NEXT_DATA_RE = re.compile(
    r'<script[^>]*id="__NEXT_DATA__"[^>]*>(.*?)</script>',
    re.DOTALL,
)


def extract_spotify_playlist_id(url: str) -> str:
    """Extract and validate a Spotify playlist ID from a public playlist URL or URI."""
    match = _SPOTIFY_URL_RE.search((url or "").strip())
    if not match:
        raise ValueError(
            "Invalid Spotify playlist URL. Expected https://open.spotify.com/playlist/..."
        )
    return match.group(1)


async def fetch_spotify_playlist(url: str) -> dict[str, Any]:
    """
    Read a public Spotify playlist via Spotify's embed endpoint without any API keys.

    Parses `<script id="__NEXT_DATA__">` JSON from `open.spotify.com/embed/playlist/{id}`
    to extract playlist title, cover art, track titles, artists, and exact durations.
    """
    playlist_id = extract_spotify_playlist_id(url)
    embed_url = f"https://open.spotify.com/embed/playlist/{playlist_id}"

    async with httpx.AsyncClient(timeout=25.0) as client:
        resp = await client.get(
            embed_url,
            headers={
                "User-Agent": (
                    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) "
                    "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36"
                ),
                "Accept-Language": "en-US,en;q=0.9",
            },
            follow_redirects=True,
        )

    if resp.status_code == 404:
        raise RuntimeError("Spotify playlist not found. Check that the link is valid and public.")
    if resp.status_code != 200:
        raise RuntimeError(f"Unable to read Spotify embed page (HTTP {resp.status_code}).")

    match = _NEXT_DATA_RE.search(resp.text)
    if not match:
        raise RuntimeError("Could not parse playlist metadata from Spotify embed page.")

    try:
        data = json.loads(match.group(1))
        entity = data["props"]["pageProps"]["state"]["data"]["entity"]
    except (KeyError, json.JSONDecodeError, TypeError) as exc:
        raise RuntimeError("Spotify embed page did not contain track data (playlist may be private).") from exc

    cover_sources = (entity.get("coverArt") or {}).get("sources") or []
    cover_url = cover_sources[0].get("url") if cover_sources else None
    raw_tracks = entity.get("trackList") or []

    tracks: list[dict[str, Any]] = []
    for item in raw_tracks:
        title = html.unescape((item.get("title") or "").strip())
        if not title:
            continue
        subtitle = html.unescape((item.get("subtitle") or "").strip())
        all_artists = (
            [a.strip() for a in subtitle.split(",") if a.strip()]
            if subtitle
            else ["Unknown Artist"]
        )
        primary_artist = extract_primary_artist(all_artists[0]) if all_artists else "Unknown Artist"
        duration_ms = item.get("duration")
        duration_sec = (
            round(duration_ms / 1000)
            if isinstance(duration_ms, (int, float)) and duration_ms > 0
            else None
        )
        tracks.append(
            {
                "title": title,
                "artist": subtitle or primary_artist,
                "primary_artist": primary_artist,
                "all_artists": all_artists,
                "duration_sec": duration_sec,
                "duration": format_duration(duration_sec),
            }
        )

    if not tracks:
        raise RuntimeError("No tracks found in this Spotify playlist. Make sure the playlist is public.")

    return {
        "playlist_id": playlist_id,
        "title": html.unescape((entity.get("name") or entity.get("title") or "Spotify Playlist").strip()),
        "cover_url": cover_url,
        "curator": html.unescape(entity["subtitle"].strip()) if isinstance(entity.get("subtitle"), str) else None,
        "source_url": f"https://open.spotify.com/playlist/{playlist_id}",
        "track_count": len(tracks),
        "tracks": tracks,
    }
