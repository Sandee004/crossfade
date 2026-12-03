import base64
import json
import re
from typing import Any

import httpx

from config import GEMINI_API_KEY, GEMINI_MODEL, MAX_IMAGE_BYTES
from scoring import extract_primary_artist

EXTRACTION_PROMPT = (
    "Extract every song listed in this music recap, Wrapped card, or playlist screenshot. "
    "Ignore artist-only rankings, listener minutes, percentages, and app UI text. "
    "If this is a single-artist recap card, apply that artist to each song. "
    'Return JSON: {"playlist_title": string, "tracks": [{"title": string, "artist": string}]}.'
)

_ALLOWED_MIME_TYPES = {
    "image/png",
    "image/jpeg",
    "image/jpg",
    "image/webp",
}


def _detect_mime_type(image_bytes: bytes, declared_mime: str | None) -> str:
    if image_bytes.startswith(b"\x89PNG\r\n\x1a\n"):
        return "image/png"
    if image_bytes.startswith(b"\xff\xd8\xff"):
        return "image/jpeg"
    if image_bytes[:4] == b"RIFF" and image_bytes[8:12] == b"WEBP":
        return "image/webp"

    cleaned = (declared_mime or "").split(";")[0].strip().lower()
    if cleaned in _ALLOWED_MIME_TYPES:
        return "image/jpeg" if cleaned == "image/jpg" else cleaned

    raise ValueError("Unsupported image format. Please upload a PNG, JPG, or WEBP screenshot.")


def _parse_json_payload(raw_text: str) -> dict[str, Any]:
    cleaned = (raw_text or "").strip()
    if cleaned.startswith("```"):
        cleaned = re.sub(r"^```(?:json)?\s*", "", cleaned, flags=re.IGNORECASE)
        cleaned = re.sub(r"\s*```$", "", cleaned)
    parsed = json.loads(cleaned)
    if not isinstance(parsed, dict):
        raise ValueError("Gemini Vision returned unexpected JSON structure.")
    return parsed


async def extract_tracks_from_screenshot(
    image_bytes: bytes,
    content_type: str | None = None,
) -> dict[str, Any]:
    """Send a recap/Wrapped screenshot to Gemini Vision and return structured {playlist_title, tracks}."""
    if not image_bytes:
        raise ValueError("Uploaded image file is empty.")
    if len(image_bytes) > MAX_IMAGE_BYTES:
        raise ValueError("Screenshot exceeds the 5 MB size limit.")

    mime_type = _detect_mime_type(image_bytes, content_type)

    if not GEMINI_API_KEY:
        raise RuntimeError(
            "GEMINI_API_KEY is not configured. Add a free Google AI Studio key in backend/.env to scan screenshots."
        )

    endpoint = (
        f"https://generativelanguage.googleapis.com/v1beta/models/{GEMINI_MODEL}:generateContent"
    )
    payload = {
        "contents": [
            {
                "parts": [
                    {"text": EXTRACTION_PROMPT},
                    {
                        "inline_data": {
                            "mime_type": mime_type,
                            "data": base64.b64encode(image_bytes).decode("ascii"),
                        }
                    },
                ]
            }
        ],
        "generationConfig": {
            "responseMimeType": "application/json",
            "temperature": 0.1,
        },
    }

    async with httpx.AsyncClient(timeout=45.0) as client:
        resp = await client.post(
            endpoint,
            headers={
                "Content-Type": "application/json",
                "x-goog-api-key": GEMINI_API_KEY,
            },
            json=payload,
        )

    if resp.status_code != 200:
        raise RuntimeError(f"Gemini Vision extraction failed ({resp.status_code}): {resp.text}")

    try:
        resp_json = resp.json()
        candidate_text = resp_json["candidates"][0]["content"]["parts"][0]["text"]
        parsed = _parse_json_payload(candidate_text)
    except (KeyError, IndexError, TypeError, json.JSONDecodeError, ValueError) as exc:
        raise RuntimeError("Could not parse structured song list from the screenshot.") from exc

    playlist_title = str(parsed.get("playlist_title") or "Wrapped / Recap Mix").strip()
    raw_tracks = parsed.get("tracks") or []

    seen: set[tuple[str, str]] = set()
    tracks: list[dict[str, Any]] = []
    for item in raw_tracks:
        if not isinstance(item, dict):
            continue
        title = str(item.get("title") or "").strip()
        artist = str(item.get("artist") or "").strip()
        if not title:
            continue
        dedupe_key = (title.lower(), artist.lower())
        if dedupe_key in seen:
            continue
        seen.add(dedupe_key)

        primary = extract_primary_artist(artist) if artist else ""
        tracks.append(
            {
                "title": title,
                "artist": artist,
                "primary_artist": primary,
                "all_artists": [artist] if artist else [],
                "duration_sec": None,
                "duration": "",
            }
        )

    if not tracks:
        raise RuntimeError(
            "No songs were detected in that screenshot. Try cropping closer to the track list."
        )

    return {
        "playlist_title": playlist_title or "Wrapped / Recap Mix",
        "track_count": len(tracks),
        "tracks": tracks,
    }
