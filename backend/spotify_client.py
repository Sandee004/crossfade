import json
import re
import time
from typing import Any, Optional

import httpx

from config import (
    SPOTIFY_BATCH_SIZE,
    SPOTIFY_CLIENT_ID,
    SPOTIFY_CLIENT_SECRET,
)
from scoring import extract_primary_artist, format_duration

_SPOTIFY_URL_RE = re.compile(
    r"(?:https?://open\.spotify\.com/(?:intl-[a-z-]+/)?playlist/|spotify:playlist:)([A-Za-z0-9]+)"
)
_NEXT_DATA_RE = re.compile(
    r'<script[^>]*id="__NEXT_DATA__"[^>]*>(.*?)</script>',
    re.DOTALL,
)

_app_token_cache: dict[str, Any] = {
    "access_token": None,
    "expires_at": 0.0,
}


def extract_spotify_playlist_id(url: str) -> str:
    """Extract and validate a Spotify playlist ID from a URL or URI."""
    match = _SPOTIFY_URL_RE.search((url or "").strip())
    if not match:
        raise ValueError("Invalid Spotify playlist URL. Expected https://open.spotify.com/playlist/...")
    return match.group(1)


async def get_app_access_token(client: Optional[httpx.AsyncClient] = None) -> Optional[str]:
    """Retrieve a cached Spotify Client Credentials token if app credentials are configured."""
    if not SPOTIFY_CLIENT_ID or not SPOTIFY_CLIENT_SECRET:
        return None

    now = time.time()
    if _app_token_cache["access_token"] and now < (_app_token_cache["expires_at"] - 60):
        return _app_token_cache["access_token"]

    async def _request(http_client: httpx.AsyncClient) -> Optional[str]:
        resp = await http_client.post(
            "https://accounts.spotify.com/api/token",
            data={"grant_type": "client_credentials"},
            auth=(SPOTIFY_CLIENT_ID, SPOTIFY_CLIENT_SECRET),
        )
        if resp.status_code != 200:
            return None
        payload = resp.json()
        token = payload.get("access_token")
        expires_in = int(payload.get("expires_in", 3600))
        if token:
            _app_token_cache["access_token"] = token
            _app_token_cache["expires_at"] = time.time() + expires_in
        return token

    if client is not None:
        return await _request(client)

    async with httpx.AsyncClient(timeout=20.0) as new_client:
        return await _request(new_client)


async def refresh_user_token(refresh_token: str) -> dict[str, Any]:
    """Refresh an expired Spotify user OAuth token."""
    if not SPOTIFY_CLIENT_ID or not SPOTIFY_CLIENT_SECRET:
        raise RuntimeError("Spotify OAuth credentials are not configured.")

    async with httpx.AsyncClient(timeout=20.0) as client:
        resp = await client.post(
            "https://accounts.spotify.com/api/token",
            data={
                "grant_type": "refresh_token",
                "refresh_token": refresh_token,
            },
            auth=(SPOTIFY_CLIENT_ID, SPOTIFY_CLIENT_SECRET),
        )
        if resp.status_code != 200:
            raise RuntimeError(f"Failed to refresh Spotify token ({resp.status_code}): {resp.text}")
        return resp.json()


async def fetch_spotify_user_profile(access_token: str) -> dict[str, Any]:
    """Fetch the authenticated Spotify user's ID and display name."""
    async with httpx.AsyncClient(timeout=15.0) as client:
        resp = await client.get(
            "https://api.spotify.com/v1/me",
            headers={"Authorization": f"Bearer {access_token}"},
        )
        if resp.status_code != 200:
            raise RuntimeError(f"Failed to read Spotify profile ({resp.status_code}): {resp.text}")
        return resp.json()


def _normalize_api_track(track_obj: Optional[dict[str, Any]]) -> Optional[dict[str, Any]]:
    if not track_obj or not track_obj.get("name"):
        return None
    artists = [a.get("name", "").strip() for a in track_obj.get("artists", []) if a.get("name")]
    primary_artist = artists[0] if artists else "Unknown Artist"
    duration_ms = track_obj.get("duration_ms")
    duration_sec = round(duration_ms / 1000) if isinstance(duration_ms, (int, float)) and duration_ms > 0 else None
    return {
        "id": track_obj.get("id") or track_obj.get("uri") or "",
        "uri": track_obj.get("uri") or (f"spotify:track:{track_obj['id']}" if track_obj.get("id") else ""),
        "title": track_obj["name"].strip(),
        "primary_artist": primary_artist,
        "all_artists": artists or [primary_artist],
        "duration_sec": duration_sec,
        "duration": format_duration(duration_sec),
    }


async def _fetch_playlist_via_api(
    playlist_id: str,
    token: str,
    client: httpx.AsyncClient,
) -> Optional[dict[str, Any]]:
    headers = {"Authorization": f"Bearer {token}"}
    meta_resp = await client.get(
        f"https://api.spotify.com/v1/playlists/{playlist_id}",
        headers=headers,
        params={"fields": "id,name,description,images,owner(display_name),tracks(total)"},
    )
    if meta_resp.status_code != 200:
        return None

    meta = meta_resp.json()
    images = meta.get("images") or []
    cover_url = images[0].get("url") if images else None
    curator = (meta.get("owner") or {}).get("display_name")

    tracks: list[dict[str, Any]] = []
    offset = 0
    while True:
        page_resp = await client.get(
            f"https://api.spotify.com/v1/playlists/{playlist_id}/tracks",
            headers=headers,
            params={
                "limit": SPOTIFY_BATCH_SIZE,
                "offset": offset,
                "fields": "items(is_local,track(id,uri,name,duration_ms,artists(name))),next,total",
            },
        )
        if page_resp.status_code != 200:
            break
        page = page_resp.json()
        items = page.get("items") or []
        for item in items:
            normalized = _normalize_api_track(item.get("track"))
            if normalized:
                tracks.append(normalized)
        if not page.get("next") or not items:
            break
        offset += SPOTIFY_BATCH_SIZE

    return {
        "playlist_id": playlist_id,
        "title": meta.get("name") or "Spotify Playlist",
        "cover_url": cover_url,
        "curator": curator,
        "source_url": f"https://open.spotify.com/playlist/{playlist_id}",
        "track_count": len(tracks) or (meta.get("tracks") or {}).get("total", 0),
        "tracks": tracks,
    }


async def _fetch_playlist_via_embed(
    playlist_id: str,
    client: httpx.AsyncClient,
) -> Optional[dict[str, Any]]:
    """Fallback public playlist parser via Spotify's embed endpoint when API credentials aren't configured."""
    resp = await client.get(
        f"https://open.spotify.com/embed/playlist/{playlist_id}",
        headers={
            "User-Agent": (
                "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) "
                "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36"
            )
        },
        follow_redirects=True,
    )
    if resp.status_code != 200:
        return None

    match = _NEXT_DATA_RE.search(resp.text)
    if not match:
        return None

    try:
        data = json.loads(match.group(1))
        entity = data["props"]["pageProps"]["state"]["data"]["entity"]
    except (KeyError, json.JSONDecodeError, TypeError):
        return None

    cover_sources = (entity.get("coverArt") or {}).get("sources") or []
    cover_url = cover_sources[0].get("url") if cover_sources else None
    raw_tracks = entity.get("trackList") or []

    tracks: list[dict[str, Any]] = []
    for item in raw_tracks:
        title = (item.get("title") or "").strip()
        if not title:
            continue
        subtitle = (item.get("subtitle") or "").strip()
        all_artists = [a.strip() for a in subtitle.split(",") if a.strip()] if subtitle else ["Unknown Artist"]
        primary_artist = extract_primary_artist(all_artists[0]) if all_artists else "Unknown Artist"
        duration_ms = item.get("duration")
        duration_sec = (
            round(duration_ms / 1000)
            if isinstance(duration_ms, (int, float)) and duration_ms > 0
            else None
        )
        uri = item.get("uri") or ""
        track_id = uri.split(":")[-1] if uri else ""
        tracks.append(
            {
                "id": track_id,
                "uri": uri,
                "title": title,
                "primary_artist": primary_artist,
                "all_artists": all_artists,
                "duration_sec": duration_sec,
                "duration": format_duration(duration_sec),
            }
        )

    return {
        "playlist_id": playlist_id,
        "title": entity.get("name") or entity.get("title") or "Spotify Playlist",
        "cover_url": cover_url,
        "curator": entity.get("subtitle"),
        "source_url": f"https://open.spotify.com/playlist/{playlist_id}",
        "track_count": len(tracks),
        "tracks": tracks,
    }


async def fetch_spotify_playlist(
    url: str,
    user_access_token: Optional[str] = None,
) -> dict[str, Any]:
    """
    Fetch Spotify playlist metadata and tracks in batches of 100.

    Uses user OAuth token or app Client Credentials first, falling back to Spotify's
    public embed JSON when API credentials are missing or restricted on editorial lists.
    """
    playlist_id = extract_spotify_playlist_id(url)

    async with httpx.AsyncClient(timeout=25.0) as client:
        token = user_access_token or await get_app_access_token(client)
        if token:
            api_result = await _fetch_playlist_via_api(playlist_id, token, client)
            if api_result and api_result["tracks"]:
                return api_result

        embed_result = await _fetch_playlist_via_embed(playlist_id, client)
        if embed_result and embed_result["tracks"]:
            return embed_result

    if not SPOTIFY_CLIENT_ID and not user_access_token:
        raise RuntimeError(
            "Unable to read this Spotify playlist without API credentials. "
            "Set SPOTIFY_CLIENT_ID and SPOTIFY_CLIENT_SECRET or connect your Spotify account."
        )
    raise RuntimeError(
        "Could not fetch Spotify playlist tracks. Verify the playlist URL is public and accessible."
    )


async def search_spotify_tracks(
    query: str,
    limit: int = 5,
    user_access_token: Optional[str] = None,
) -> list[dict[str, Any]]:
    """Query Spotify's /v1/search?type=track endpoint and return normalized candidates."""
    if not query.strip():
        return []

    async with httpx.AsyncClient(timeout=20.0) as client:
        token = user_access_token or await get_app_access_token(client)
        if not token:
            raise RuntimeError(
                "Spotify API credentials (SPOTIFY_CLIENT_ID/SPOTIFY_CLIENT_SECRET) or "
                "a connected Spotify account are required to search Spotify tracks."
            )

        resp = await client.get(
            "https://api.spotify.com/v1/search",
            headers={"Authorization": f"Bearer {token}"},
            params={"q": query, "type": "track", "limit": limit},
        )
        if resp.status_code != 200:
            raise RuntimeError(f"Spotify search failed ({resp.status_code}): {resp.text}")

        items = (resp.json().get("tracks") or {}).get("items") or []
        candidates: list[dict[str, Any]] = []
        for item in items:
            artists = [a.get("name", "").strip() for a in item.get("artists", []) if a.get("name")]
            duration_ms = item.get("duration_ms")
            duration_sec = (
                round(duration_ms / 1000)
                if isinstance(duration_ms, (int, float)) and duration_ms > 0
                else None
            )
            uri = item.get("uri") or ""
            if not uri:
                continue
            candidates.append(
                {
                    "id": uri,
                    "title": item.get("name", "").strip(),
                    "channel": ", ".join(artists) if artists else "Spotify",
                    "artists": artists,
                    "duration_sec": duration_sec,
                    "duration": format_duration(duration_sec),
                    "url": (item.get("external_urls") or {}).get("spotify"),
                }
            )
        return candidates


async def create_spotify_playlist(
    access_token: str,
    name: str,
    track_uris: list[str],
    public: bool = False,
) -> dict[str, Any]:
    """
    Create a Spotify playlist on the user's account and add track URIs in batches of 100.
    """
    valid_uris = [uri for uri in track_uris if uri and uri.startswith("spotify:track:")]
    if not valid_uris:
        raise ValueError("No valid Spotify track URIs available to export.")

    async with httpx.AsyncClient(timeout=25.0) as client:
        headers = {
            "Authorization": f"Bearer {access_token}",
            "Content-Type": "application/json",
        }
        profile_resp = await client.get("https://api.spotify.com/v1/me", headers=headers)
        if profile_resp.status_code != 200:
            raise RuntimeError(f"Spotify auth failed ({profile_resp.status_code}): {profile_resp.text}")
        user_id = profile_resp.json()["id"]

        create_resp = await client.post(
            f"https://api.spotify.com/v1/users/{user_id}/playlists",
            headers=headers,
            json={
                "name": name,
                "public": public,
                "description": "Converted with Crossfade",
            },
        )
        if create_resp.status_code not in (200, 201):
            raise RuntimeError(
                f"Failed to create Spotify playlist ({create_resp.status_code}): {create_resp.text}"
            )
        playlist_data = create_resp.json()
        playlist_id = playlist_data["id"]
        playlist_url = (playlist_data.get("external_urls") or {}).get(
            "spotify", f"https://open.spotify.com/playlist/{playlist_id}"
        )

        # Batch track writes at 100 URIs per request per Spotify API limits
        added_count = 0
        for i in range(0, len(valid_uris), SPOTIFY_BATCH_SIZE):
            batch = valid_uris[i : i + SPOTIFY_BATCH_SIZE]
            add_resp = await client.post(
                f"https://api.spotify.com/v1/playlists/{playlist_id}/tracks",
                headers=headers,
                json={"uris": batch},
            )
            if add_resp.status_code not in (200, 201):
                raise RuntimeError(
                    f"Failed adding Spotify tracks batch ({add_resp.status_code}): {add_resp.text}"
                )
            added_count += len(batch)

        return {
            "playlist_id": playlist_id,
            "playlist_url": playlist_url,
            "added_count": added_count,
            "skipped_count": len(track_uris) - len(valid_uris),
        }
