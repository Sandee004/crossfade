import hashlib
import hmac
import os
import secrets
import sys
import time
import uuid
from typing import Any, Optional
from urllib.parse import urlparse

from fastapi import Request, Response
from slowapi import Limiter
from slowapi.util import get_remote_address

import config
import converter
from models import ConversionJob, JobTrack
from schemas import JobDetailResponse

# Capture initial OAuth settings so test patches on main, routes.auth, or config are all detected.
_INITIAL_GOOGLE_CLIENT_ID = config.GOOGLE_CLIENT_ID
_INITIAL_GOOGLE_CLIENT_SECRET = config.GOOGLE_CLIENT_SECRET

# In-memory CSRF state store for OAuth redirects: state -> metadata
_oauth_states: dict[str, dict[str, Any]] = {}
_OAUTH_STATE_TTL_SEC = 600


def get_client_ip(request: Request) -> str:
    """Resolve client IP from X-Forwarded-For or direct socket address."""
    forwarded = request.headers.get("X-Forwarded-For")
    if forwarded:
        first = forwarded.split(",")[0].strip()
        if first:
            return first
    return get_remote_address(request)


limiter = Limiter(key_func=get_client_ip)


def _compute_session_signature(session_id: str) -> str:
    return hmac.new(
        config.SESSION_SECRET.encode("utf-8"),
        session_id.encode("utf-8"),
        hashlib.sha256,
    ).hexdigest()


def sign_session_id(session_id: str) -> str:
    """Sign a session ID with HMAC-SHA256 for cookie tamper protection."""
    return f"{session_id}.{_compute_session_signature(session_id)}"


def verify_session_cookie(cookie_value: Optional[str]) -> Optional[str]:
    """Verify and extract the session ID from a signed session cookie."""
    if not cookie_value or "." not in cookie_value:
        return None
    session_id, sig = cookie_value.rsplit(".", 1)
    if hmac.compare_digest(sig, _compute_session_signature(session_id)):
        return session_id
    return None


def get_session_id(request: Request) -> Optional[str]:
    """Return the verified session cookie ID or fallback X-Session-Id header."""
    cookie_val = request.cookies.get(config.SESSION_COOKIE_NAME)
    verified = verify_session_cookie(cookie_val)
    if verified:
        return verified
    header_sid = request.headers.get("X-Session-Id")
    return header_sid.strip() if header_sid and header_sid.strip() else None


def get_or_create_session_id(request: Request) -> tuple[str, bool]:
    """Return existing session ID or generate a fresh UUID and flag it as new."""
    existing = get_session_id(request)
    if existing:
        return existing, False
    return str(uuid.uuid4()), True


def is_https_request(request: Optional[Request]) -> bool:
    """Determine whether the incoming request arrived over HTTPS."""
    if request is None:
        return False
    proto = request.headers.get("x-forwarded-proto", request.url.scheme)
    return proto.split(",")[0].strip().lower() == "https"


def set_session_cookie(
    response: Response,
    session_id: str,
    request: Optional[Request] = None,
) -> None:
    """Attach the signed HTTP-only session cookie to a response."""
    response.set_cookie(
        key=config.SESSION_COOKIE_NAME,
        value=sign_session_id(session_id),
        httponly=True,
        samesite="lax",
        secure=is_https_request(request),
        max_age=60 * 60 * 24 * 30,
        path="/",
    )


def _resolve_google_setting(
    name: str,
    initial_value: str,
    module_value: Optional[str] = None,
) -> str:
    main_mod = sys.modules.get("main") or sys.modules.get("backend.main")
    if main_mod is not None:
        main_val = getattr(main_mod, name, initial_value)
        if main_val != initial_value:
            return main_val
    if module_value is not None and module_value != initial_value:
        return module_value
    return getattr(config, name)


def get_google_oauth_credentials(
    module_client_id: Optional[str] = None,
    module_client_secret: Optional[str] = None,
) -> tuple[str, str]:
    """Return Google OAuth client ID and secret, honoring runtime or test patches."""
    client_id = _resolve_google_setting(
        "GOOGLE_CLIENT_ID",
        _INITIAL_GOOGLE_CLIENT_ID,
        module_client_id,
    )
    client_secret = _resolve_google_setting(
        "GOOGLE_CLIENT_SECRET",
        _INITIAL_GOOGLE_CLIENT_SECRET,
        module_client_secret,
    )
    return client_id, client_secret


def resolve_google_redirect_uri(request: Request) -> str:
    """Compute the Google OAuth callback URL from config or forwarded request headers."""
    if config.GOOGLE_REDIRECT_URI:
        return config.GOOGLE_REDIRECT_URI
    proto = request.headers.get("x-forwarded-proto", request.url.scheme).split(",")[0].strip()
    host = (
        request.headers.get("x-forwarded-host")
        or request.headers.get("host")
        or request.url.netloc
    )
    return f"{proto}://{host}/auth/google/callback"


def prune_expired_oauth_states() -> None:
    """Remove OAuth CSRF state tokens older than the TTL window."""
    cutoff = time.time() - _OAUTH_STATE_TTL_SEC
    expired = [k for k, v in _oauth_states.items() if v.get("created_at", 0) < cutoff]
    for k in expired:
        _oauth_states.pop(k, None)


def create_oauth_state(
    provider: str,
    session_id: str,
    redirect_to: str,
    redirect_uri: str,
) -> str:
    """Create and store a time-bounded CSRF state entry for OAuth login."""
    prune_expired_oauth_states()
    state = secrets.token_urlsafe(24)
    _oauth_states[state] = {
        "provider": provider,
        "session_id": session_id,
        "redirect_to": redirect_to,
        "redirect_uri": redirect_uri,
        "created_at": time.time(),
    }
    return state


def pop_oauth_state(state: Optional[str]) -> Optional[dict[str, Any]]:
    """Prune expired states and consume a matching OAuth CSRF state entry."""
    prune_expired_oauth_states()
    return _oauth_states.pop(state, None) if state else None


def safe_redirect_target(
    redirect_to: Optional[str],
    query_suffix: str,
    request: Optional[Request] = None,
) -> str:
    """Validate an OAuth redirect target against allowed hosts and append query params."""
    default_base = config.FRONTEND_URL.rstrip("/")
    candidate = (redirect_to or "").strip()
    if candidate:
        parsed = urlparse(candidate)
        allowed_hosts = {
            "localhost",
            "127.0.0.1",
            urlparse(config.FRONTEND_URL).hostname,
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


def job_to_detail(job: ConversionJob, tracks: list[JobTrack]) -> JobDetailResponse:
    """Serialize a ConversionJob and its ordered JobTrack rows into JobDetailResponse."""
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
