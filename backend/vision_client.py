import base64
import hashlib
import io
import json
import re
from typing import Any

import httpx
from PIL import Image, ImageOps, UnidentifiedImageError

from config import (
    CLOUDFLARE_ACCOUNT_ID,
    CLOUDFLARE_API_TOKEN,
    CLOUDFLARE_VISION_MODEL,
    GEMINI_API_KEY,
    GEMINI_MODEL,
    GROQ_API_KEY,
    GROQ_MODEL,
    IMAGE_MAX_WIDTH,
    MAX_IMAGE_BYTES,
    OPENROUTER_API_KEY,
    OPENROUTER_MODEL,
)
from scoring import extract_primary_artist

EXTRACTION_PROMPT = (
    "Extract every song listed in this music recap, Wrapped card, or playlist screenshot. "
    "Ignore artist-only rankings, listener minutes, percentages, and app UI text. "
    "If this is a single-artist recap card, apply that artist to each song. "
    'Return ONLY valid JSON: {"playlist_title": string, "tracks": [{"title": string, "artist": string}]}.'
)

_ALLOWED_PIL_FORMATS = {"PNG", "JPEG", "WEBP"}


class AllVisionProvidersFailedError(RuntimeError):
    """Raised when every configured Vision AI provider fails or none are configured."""


def compute_image_hash(image_bytes: bytes) -> str:
    """Compute SHA-256 digest for image deduplication caching."""
    return hashlib.sha256(image_bytes).hexdigest()


def configured_vision_providers() -> list[str]:
    """Return active Vision AI providers in priority fallback order."""
    providers: list[str] = []
    if GEMINI_API_KEY:
        providers.append("gemini")
    if OPENROUTER_API_KEY:
        providers.append("openrouter")
    if GROQ_API_KEY:
        providers.append("groq")
    if CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN:
        providers.append("cloudflare")
    return providers


def prepare_image_for_vision(image_bytes: bytes) -> tuple[bytes, str]:
    """
    Validate image bytes and resize to max 1024px wide via Pillow before Vision API calls.
    """
    if not image_bytes:
        raise ValueError("Uploaded image file is empty.")
    if len(image_bytes) > MAX_IMAGE_BYTES:
        raise ValueError("Screenshot exceeds the 5 MB size limit.")

    try:
        with Image.open(io.BytesIO(image_bytes)) as img:
            if (img.format or "").upper() not in _ALLOWED_PIL_FORMATS:
                raise ValueError("Unsupported image format. Please upload a PNG, JPG, or WEBP screenshot.")

            img = ImageOps.exif_transpose(img)
            if img.width > IMAGE_MAX_WIDTH:
                new_height = max(1, round(img.height * (IMAGE_MAX_WIDTH / img.width)))
                img = img.resize((IMAGE_MAX_WIDTH, new_height), Image.Resampling.LANCZOS)

            if img.mode in ("RGBA", "LA", "P"):
                rgba = img.convert("RGBA")
                background = Image.new("RGB", rgba.size, (12, 12, 14))
                background.paste(rgba, mask=rgba.split()[3])
                rgb = background
            elif img.mode != "RGB":
                rgb = img.convert("RGB")
            else:
                rgb = img

            out = io.BytesIO()
            rgb.save(out, format="JPEG", quality=85, optimize=True)
            return out.getvalue(), "image/jpeg"
    except (UnidentifiedImageError, OSError, SyntaxError) as exc:
        raise ValueError("Unsupported or corrupted image file. Upload a valid PNG, JPG, or WEBP.") from exc


def _parse_json_payload(raw_text: str) -> dict[str, Any]:
    cleaned = (raw_text or "").strip()
    if cleaned.startswith("```"):
        cleaned = re.sub(r"^```(?:json)?\s*", "", cleaned, flags=re.IGNORECASE)
        cleaned = re.sub(r"\s*```$", "", cleaned)

    try:
        parsed = json.loads(cleaned)
    except json.JSONDecodeError:
        # Recover JSON object if a backup model wrapped it with brief prose
        match = re.search(r"\{.*\}", cleaned, re.DOTALL)
        if not match:
            raise
        parsed = json.loads(match.group(0))

    if not isinstance(parsed, dict):
        raise ValueError("Vision model returned unexpected JSON structure.")
    return parsed


def _normalize_extracted_payload(raw_text: str, provider: str) -> dict[str, Any]:
    parsed = _parse_json_payload(raw_text)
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
        raise RuntimeError(f"{provider} returned 0 tracks from the screenshot.")

    return {
        "playlist_title": playlist_title or "Wrapped / Recap Mix",
        "track_count": len(tracks),
        "provider": provider,
        "tracks": tracks,
    }


async def _call_gemini(image_bytes: bytes, mime_type: str, client: httpx.AsyncClient) -> dict[str, Any]:
    endpoint = f"https://generativelanguage.googleapis.com/v1beta/models/{GEMINI_MODEL}:generateContent"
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
    resp = await client.post(
        endpoint,
        headers={
            "Content-Type": "application/json",
            "x-goog-api-key": GEMINI_API_KEY,
        },
        json=payload,
    )
    if resp.status_code != 200:
        raise RuntimeError(f"Gemini failed ({resp.status_code}): {resp.text[:200]}")

    text = resp.json()["candidates"][0]["content"]["parts"][0]["text"]
    return _normalize_extracted_payload(text, "gemini")


async def _call_openai_compatible_vision(
    *,
    provider: str,
    endpoint: str,
    api_key: str,
    model: str,
    image_bytes: bytes,
    mime_type: str,
    client: httpx.AsyncClient,
    extra_headers: dict[str, str] | None = None,
) -> dict[str, Any]:
    b64 = base64.b64encode(image_bytes).decode("ascii")
    headers = {
        "Authorization": f"Bearer {api_key}",
        "Content-Type": "application/json",
        **(extra_headers or {}),
    }
    payload = {
        "model": model,
        "temperature": 0.1,
        "max_tokens": 1200,
        "messages": [
            {
                "role": "user",
                "content": [
                    {"type": "text", "text": EXTRACTION_PROMPT},
                    {"type": "image_url", "image_url": {"url": f"data:{mime_type};base64,{b64}"}},
                ],
            }
        ],
    }
    resp = await client.post(endpoint, headers=headers, json=payload)
    if resp.status_code != 200:
        raise RuntimeError(f"{provider} ({model}) failed ({resp.status_code}): {resp.text[:200]}")

    content = resp.json()["choices"][0]["message"]["content"]
    if isinstance(content, list):
        content = "".join(
            part.get("text", "") for part in content if isinstance(part, dict)
        )
    return _normalize_extracted_payload(str(content), provider)


async def _call_openrouter(image_bytes: bytes, mime_type: str, client: httpx.AsyncClient) -> dict[str, Any]:
    models_to_try = [OPENROUTER_MODEL]
    if OPENROUTER_MODEL != "openrouter/free":
        models_to_try.append("openrouter/free")

    last_err: Exception | None = None
    for model in models_to_try:
        try:
            return await _call_openai_compatible_vision(
                provider="openrouter",
                endpoint="https://openrouter.ai/api/v1/chat/completions",
                api_key=OPENROUTER_API_KEY,
                model=model,
                image_bytes=image_bytes,
                mime_type=mime_type,
                client=client,
                extra_headers={"X-Title": "Crossfade"},
            )
        except Exception as exc:
            last_err = exc
    raise RuntimeError(str(last_err) if last_err else "OpenRouter failed")


async def _call_groq(image_bytes: bytes, mime_type: str, client: httpx.AsyncClient) -> dict[str, Any]:
    return await _call_openai_compatible_vision(
        provider="groq",
        endpoint="https://api.groq.com/openai/v1/chat/completions",
        api_key=GROQ_API_KEY,
        model=GROQ_MODEL,
        image_bytes=image_bytes,
        mime_type=mime_type,
        client=client,
    )


async def _call_cloudflare(image_bytes: bytes, _mime_type: str, client: httpx.AsyncClient) -> dict[str, Any]:
    endpoint = (
        f"https://api.cloudflare.com/client/v4/accounts/{CLOUDFLARE_ACCOUNT_ID}"
        f"/ai/run/{CLOUDFLARE_VISION_MODEL}"
    )
    resp = await client.post(
        endpoint,
        headers={
            "Authorization": f"Bearer {CLOUDFLARE_API_TOKEN}",
            "Content-Type": "application/json",
        },
        json={
            "prompt": EXTRACTION_PROMPT,
            "image": list(image_bytes),
            "max_tokens": 1200,
        },
    )
    if resp.status_code != 200:
        raise RuntimeError(f"Cloudflare AI failed ({resp.status_code}): {resp.text[:200]}")

    body = resp.json()
    result = body.get("result") or {}
    text = result.get("response") or result.get("description") or ""
    return _normalize_extracted_payload(str(text), "cloudflare")


async def extract_tracks_from_screenshot(
    image_bytes: bytes,
) -> dict[str, Any]:
    """
    Resize image to <=1024px wide and run the Vision AI fallback chain:
    Gemini -> OpenRouter (free vision) -> Groq (Llama 4 Scout) -> Cloudflare Workers AI.
    """
    resized_bytes, mime_type = prepare_image_for_vision(image_bytes)

    chain: list[tuple[str, Any]] = []
    if GEMINI_API_KEY:
        chain.append(("gemini", _call_gemini))
    if OPENROUTER_API_KEY:
        chain.append(("openrouter", _call_openrouter))
    if GROQ_API_KEY:
        chain.append(("groq", _call_groq))
    if CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN:
        chain.append(("cloudflare", _call_cloudflare))

    if not chain:
        raise AllVisionProvidersFailedError(
            "No Vision AI keys are configured on the server. Falling back to local browser OCR."
        )

    errors: list[str] = []
    async with httpx.AsyncClient(timeout=35.0) as client:
        for name, caller in chain:
            try:
                return await caller(resized_bytes, mime_type, client)
            except Exception as exc:
                errors.append(f"{name}: {exc}")

    raise AllVisionProvidersFailedError(
        "All Vision AI providers failed (" + "; ".join(errors) + ")"
    )
