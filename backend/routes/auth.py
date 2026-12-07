from datetime import datetime, timedelta, timezone
from typing import Optional
from urllib.parse import urlencode

import httpx
from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response
from fastapi.responses import RedirectResponse
from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from config import (
    FRONTEND_URL,
    GEMINI_API_KEY,
    GOOGLE_CLIENT_ID,
    GOOGLE_CLIENT_SECRET,
)
from database import get_db
from models import OAuthToken
from schemas import AuthProviderStatus, AuthStatusResponse
from utils import (
    create_oauth_state,
    get_google_oauth_credentials,
    get_or_create_session_id,
    get_session_id,
    pop_oauth_state,
    resolve_google_redirect_uri,
    safe_redirect_target,
    set_session_cookie,
)
import vision_client
import youtube_client

router = APIRouter(tags=["auth"])


@router.get("/auth/status", response_model=AuthStatusResponse)
async def auth_status(
    request: Request,
    response: Response,
    db: AsyncSession = Depends(get_db),
):
    session_id, is_new = get_or_create_session_id(request)
    if is_new:
        set_session_cookie(response, session_id)

    client_id, client_secret = get_google_oauth_credentials(
        GOOGLE_CLIENT_ID,
        GOOGLE_CLIENT_SECRET,
    )
    stmt = select(OAuthToken).where(
        OAuthToken.session_id == session_id,
        OAuthToken.provider == "google",
    )
    g_row = (await db.execute(stmt)).scalar_one_or_none()
    return AuthStatusResponse(
        google=AuthProviderStatus(
            connected=g_row is not None,
            configured=bool(client_id and client_secret),
            account_id=g_row.account_id if g_row else None,
            account_name=g_row.account_name if g_row else None,
        ),
        gemini_configured=bool(GEMINI_API_KEY),
        ai_providers=vision_client.configured_vision_providers(),
    )


@router.post("/auth/logout")
async def auth_logout(
    request: Request,
    db: AsyncSession = Depends(get_db),
):
    session_id = get_session_id(request)
    if session_id:
        stmt = delete(OAuthToken).where(
            OAuthToken.session_id == session_id,
            OAuthToken.provider == "google",
        )
        await db.execute(stmt)
        await db.commit()
    return {"status": "disconnected", "provider": "google"}


@router.get("/auth/google")
async def auth_google_login(
    request: Request,
    redirect_to: Optional[str] = Query(default=None),
):
    client_id, client_secret = get_google_oauth_credentials(
        GOOGLE_CLIENT_ID,
        GOOGLE_CLIENT_SECRET,
    )
    if not client_id or not client_secret:
        raise HTTPException(
            status_code=503,
            detail="Google OAuth is not configured. Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET.",
        )

    session_id, _ = get_or_create_session_id(request)
    callback_uri = resolve_google_redirect_uri(request)
    state = create_oauth_state(
        provider="google",
        session_id=session_id,
        redirect_to=redirect_to or FRONTEND_URL,
        redirect_uri=callback_uri,
    )

    params = {
        "client_id": client_id,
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
    set_session_cookie(redirect_resp, session_id, request)
    return redirect_resp


@router.get("/auth/google/callback")
async def auth_google_callback(
    request: Request,
    code: Optional[str] = Query(default=None),
    state: Optional[str] = Query(default=None),
    error: Optional[str] = Query(default=None),
    db: AsyncSession = Depends(get_db),
):
    state_entry = pop_oauth_state(state)
    if state_entry is None or state_entry.get("provider") != "google":
        raise HTTPException(status_code=400, detail="Invalid or expired Google OAuth state.")

    redirect_base = state_entry.get("redirect_to") or FRONTEND_URL
    callback_uri = state_entry.get("redirect_uri") or resolve_google_redirect_uri(request)
    if error or not code:
        return RedirectResponse(
            url=safe_redirect_target(
                redirect_base, urlencode({"auth_error": error or "missing_code"}), request
            ),
            status_code=302,
        )

    client_id, client_secret = get_google_oauth_credentials(
        GOOGLE_CLIENT_ID,
        GOOGLE_CLIENT_SECRET,
    )
    async with httpx.AsyncClient(timeout=20.0) as client:
        token_resp = await client.post(
            "https://oauth2.googleapis.com/token",
            data={
                "code": code,
                "client_id": client_id,
                "client_secret": client_secret,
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
        url=safe_redirect_target(redirect_base, urlencode({"connected": "google"}), request),
        status_code=302,
    )
    set_session_cookie(redirect_resp, session_id, request)
    return redirect_resp
