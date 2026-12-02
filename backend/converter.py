import asyncio
import json
import random
import uuid
from datetime import datetime, timedelta, timezone
from typing import Any, Optional

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from config import (
    SPOTIFY_CLIENT_ID,
    SPOTIFY_CLIENT_SECRET,
    TOP_CANDIDATES_LIMIT,
    YT_SEARCH_DELAY_MAX,
    YT_SEARCH_DELAY_MIN,
)
from database import AsyncSessionLocal
from models import ConversionJob, JobTrack, OAuthToken, TrackCache, utcnow
from schemas import CandidateItem, Direction, ExportLink, JobTrackOut, StreamTrackEvent
from scoring import (
    build_cache_key,
    classify_score,
    clean_title_for_search,
    extract_primary_artist,
    format_duration,
    rank_candidates,
)
import spotify_client
import youtube_client


class JobStreamBroker:
    """In-memory pub/sub broker for broadcasting live SSE track updates per job."""

    def __init__(self) -> None:
        self._subscribers: dict[str, set[asyncio.Queue[dict[str, Any]]]] = {}
        self._tasks: dict[str, asyncio.Task[Any]] = {}

    def subscribe(self, job_id: str) -> asyncio.Queue[dict[str, Any]]:
        queue: asyncio.Queue[dict[str, Any]] = asyncio.Queue()
        self._subscribers.setdefault(job_id, set()).add(queue)
        return queue

    def unsubscribe(self, job_id: str, queue: asyncio.Queue[dict[str, Any]]) -> None:
        subs = self._subscribers.get(job_id)
        if not subs:
            return
        subs.discard(queue)
        if not subs:
            self._subscribers.pop(job_id, None)

    def publish(self, job_id: str, payload: dict[str, Any]) -> None:
        for queue in list(self._subscribers.get(job_id, ())):
            queue.put_nowait(payload)

    def register_task(self, job_id: str, task: asyncio.Task[Any]) -> None:
        self._tasks[job_id] = task
        task.add_done_callback(lambda _t: self._tasks.pop(job_id, None))

    def is_running(self, job_id: str) -> bool:
        task = self._tasks.get(job_id)
        return task is not None and not task.done()


stream_broker = JobStreamBroker()


def infer_direction(url: str, explicit: Optional[Direction] = None) -> Direction:
    """Infer conversion direction from URL or validate an explicitly provided direction."""
    lower = (url or "").strip().lower()
    if "open.spotify.com" in lower or lower.startswith("spotify:playlist:"):
        detected: Direction = "spotify_to_yt"
    elif "youtube.com" in lower or "youtu.be" in lower:
        detected = "yt_to_spotify"
    elif explicit is not None:
        return explicit
    else:
        raise ValueError("URL must be a valid Spotify or YouTube playlist link.")

    if explicit is not None and explicit != detected:
        raise ValueError(
            f"URL belongs to {'Spotify' if detected == 'spotify_to_yt' else 'YouTube'}, "
            f"which does not match selected direction '{explicit}'."
        )
    return detected


def _parse_json_list(raw: Optional[str]) -> list[Any]:
    if not raw:
        return []
    try:
        parsed = json.loads(raw)
        return parsed if isinstance(parsed, list) else []
    except json.JSONDecodeError:
        return []


def job_track_to_schema(track: JobTrack) -> JobTrackOut:
    raw_candidates = _parse_json_list(track.candidates_json)
    candidates = [CandidateItem(**c) for c in raw_candidates if isinstance(c, dict)]
    return JobTrackOut(
        id=track.id,
        track_index=track.track_index,
        title=track.source_title,
        artist=track.source_artist,
        duration=format_duration(track.source_duration_sec),
        duration_sec=track.source_duration_sec,
        matched_id=track.matched_id,
        confidence=track.confidence,
        status=track.status,  # type: ignore[arg-type]
        needs_review=track.status == "needs_review",
        candidates=candidates,
    )


def parse_result_links(raw: Optional[str]) -> list[ExportLink]:
    return [ExportLink(**item) for item in _parse_json_list(raw) if isinstance(item, dict)]


async def get_valid_provider_token(
    db: AsyncSession,
    session_id: Optional[str],
    provider: str,
) -> Optional[OAuthToken]:
    """Return a non-expired OAuthToken for the session/provider, refreshing if needed."""
    if not session_id:
        return None

    stmt = select(OAuthToken).where(
        OAuthToken.session_id == session_id,
        OAuthToken.provider == provider,
    )
    token_row = (await db.execute(stmt)).scalar_one_or_none()
    if token_row is None:
        return None

    now = datetime.now(timezone.utc)
    expires_at = token_row.expires_at
    if expires_at is not None and expires_at.tzinfo is None:
        expires_at = expires_at.replace(tzinfo=timezone.utc)

    if expires_at is not None and now >= (expires_at - timedelta(seconds=60)):
        if not token_row.refresh_token:
            return None
        if provider == "spotify":
            refreshed = await spotify_client.refresh_user_token(token_row.refresh_token)
        else:
            refreshed = await youtube_client.refresh_google_token(token_row.refresh_token)

        token_row.access_token = refreshed["access_token"]
        if refreshed.get("refresh_token"):
            token_row.refresh_token = refreshed["refresh_token"]
        expires_in = int(refreshed.get("expires_in", 3600))
        token_row.expires_at = now + timedelta(seconds=expires_in)
        await db.commit()
        await db.refresh(token_row)

    return token_row


async def fetch_playlist_preview(
    db: AsyncSession,
    url: str,
    direction: Optional[Direction] = None,
    session_id: Optional[str] = None,
) -> dict[str, Any]:
    """Fetch source playlist metadata and track list for preview or conversion setup."""
    resolved_direction = infer_direction(url, direction)
    if resolved_direction == "spotify_to_yt":
        token_row = await get_valid_provider_token(db, session_id, "spotify")
        user_token = token_row.access_token if token_row else None
        data = await spotify_client.fetch_spotify_playlist(url, user_access_token=user_token)
    else:
        data = await youtube_client.extract_youtube_playlist(url)

    data["direction"] = resolved_direction
    return data


async def create_conversion_job(
    db: AsyncSession,
    url: str,
    direction: Optional[Direction] = None,
    playlist_name: Optional[str] = None,
    session_id: Optional[str] = None,
) -> ConversionJob:
    """Extract source playlist tracks and persist a pending ConversionJob + JobTrack rows."""
    resolved_direction = infer_direction(url, direction)
    if resolved_direction == "yt_to_spotify":
        has_app_creds = bool(SPOTIFY_CLIENT_ID and SPOTIFY_CLIENT_SECRET)
        spotify_token = await get_valid_provider_token(db, session_id, "spotify")
        if not has_app_creds and spotify_token is None:
            raise RuntimeError(
                "YouTube to Spotify conversion requires Spotify API credentials "
                "(SPOTIFY_CLIENT_ID / SPOTIFY_CLIENT_SECRET) or a connected Spotify account."
            )

    playlist = await fetch_playlist_preview(db, url, resolved_direction, session_id=session_id)
    tracks = playlist.get("tracks") or []
    if not tracks:
        raise RuntimeError("No tracks found in playlist.")

    job_id = str(uuid.uuid4())
    job = ConversionJob(
        job_id=job_id,
        direction=playlist["direction"],
        source_url=playlist["source_url"],
        playlist_name=playlist_name or playlist.get("title") or "Converted Playlist",
        cover_url=playlist.get("cover_url"),
        status="pending",
        total_tracks=len(tracks),
        processed_tracks=0,
    )
    db.add(job)

    for idx, track in enumerate(tracks):
        all_artists = track.get("all_artists") or []
        db.add(
            JobTrack(
                job_id=job_id,
                track_index=idx,
                source_title=track["title"],
                source_artist=track.get("primary_artist") or "Unknown Artist",
                source_all_artists=json.dumps(all_artists),
                source_duration_sec=track.get("duration_sec"),
                source_id=track.get("uri") or track.get("id"),
                status="pending",
            )
        )

    await db.commit()
    await db.refresh(job)
    return job


def compute_guest_result_links(direction: str, tracks: list[JobTrack]) -> list[dict[str, Any]]:
    """Build chunked Guest output links for Spotify -> YouTube jobs."""
    if direction != "spotify_to_yt":
        return []
    video_ids = [t.matched_id for t in sorted(tracks, key=lambda x: x.track_index) if t.matched_id]
    return youtube_client.build_guest_watch_links(video_ids)


async def recompute_job_result_links(db: AsyncSession, job: ConversionJob) -> list[dict[str, Any]]:
    """Refresh stored result_links_json from current JobTrack matches."""
    stmt = select(JobTrack).where(JobTrack.job_id == job.job_id).order_by(JobTrack.track_index)
    tracks = list((await db.execute(stmt)).scalars().all())
    links = compute_guest_result_links(job.direction, tracks)
    if links:
        job.result_links_json = json.dumps(links)
        await db.commit()
    return links


async def _upsert_track_cache(
    db: AsyncSession,
    *,
    cache_key: str,
    direction: str,
    matched_id: str,
    duration_sec: Optional[int],
    matched_title: Optional[str],
    matched_artist: Optional[str],
    matched_channel: Optional[str],
) -> None:
    if not cache_key or not matched_id:
        return
    cached = await db.get(TrackCache, cache_key)
    if cached is None:
        cached = TrackCache(cache_key=cache_key)
        db.add(cached)

    if direction == "spotify_to_yt":
        cached.youtube_video_id = matched_id
    else:
        cached.spotify_track_uri = matched_id

    if duration_sec is not None:
        cached.duration_sec = duration_sec
    if matched_title:
        cached.matched_title = matched_title
    if matched_artist:
        cached.matched_artist = matched_artist
    if matched_channel:
        cached.matched_channel = matched_channel
    cached.updated_at = utcnow()


async def update_track_cache_from_swap(
    db: AsyncSession,
    *,
    direction: str,
    track: JobTrack,
    matched_id: str,
    matched_candidate: Optional[dict[str, Any]],
) -> None:
    """Persist user-verified swap selection into track_cache for future runs."""
    cache_key = build_cache_key(track.source_artist, track.source_title)
    await _upsert_track_cache(
        db,
        cache_key=cache_key,
        direction=direction,
        matched_id=matched_id,
        duration_sec=(matched_candidate or {}).get("duration_sec") or track.source_duration_sec,
        matched_title=(matched_candidate or {}).get("title"),
        matched_artist=track.source_artist,
        matched_channel=(matched_candidate or {}).get("channel"),
    )


def _candidate_from_cache(cached: TrackCache, direction: str) -> Optional[dict[str, Any]]:
    if direction == "spotify_to_yt" and cached.youtube_video_id:
        vid = cached.youtube_video_id
        return {
            "id": vid,
            "title": cached.matched_title or vid,
            "channel": cached.matched_channel or "Cached Match",
            "duration": format_duration(cached.duration_sec),
            "duration_sec": cached.duration_sec,
            "score": 1.0,
            "url": f"https://www.youtube.com/watch?v={vid}",
        }
    if direction == "yt_to_spotify" and cached.spotify_track_uri:
        uri = cached.spotify_track_uri
        track_id = uri.split(":")[-1]
        return {
            "id": uri,
            "title": cached.matched_title or uri,
            "channel": cached.matched_channel or cached.matched_artist or "Cached Match",
            "duration": format_duration(cached.duration_sec),
            "duration_sec": cached.duration_sec,
            "score": 1.0,
            "url": f"https://open.spotify.com/track/{track_id}",
        }
    return None


async def run_conversion_job(job_id: str, session_id: Optional[str] = None) -> None:
    """
    Background worker that resolves all pending JobTrack items for a job,
    updates SQLite incrementally for crash recovery, and emits live SSE events.
    """
    try:
        async with AsyncSessionLocal() as db:
            job = await db.get(ConversionJob, job_id)
            if job is None:
                return

            job.status = "running"
            job.error_message = None
            await db.commit()

            all_tracks_stmt = (
                select(JobTrack).where(JobTrack.job_id == job_id).order_by(JobTrack.track_index)
            )
            all_tracks = list((await db.execute(all_tracks_stmt)).scalars().all())
            pending_tracks = [t for t in all_tracks if t.status == "pending"]
            completed_so_far = len(all_tracks) - len(pending_tracks)

            spotify_token_row = await get_valid_provider_token(db, session_id, "spotify")
            spotify_user_token = spotify_token_row.access_token if spotify_token_row else None

            did_yt_search_prev = False

            for track in pending_tracks:
                cache_key = build_cache_key(track.source_artist, track.source_title)
                cached = await db.get(TrackCache, cache_key)
                cached_candidate = _candidate_from_cache(cached, job.direction) if cached else None

                top_candidates: list[dict[str, Any]] = []
                if cached_candidate is not None:
                    top_candidates = [cached_candidate]
                    track.matched_id = cached_candidate["id"]
                    track.confidence = 1.0
                    track.status = "matched"
                    track.candidates_json = json.dumps(top_candidates)
                else:
                    if job.direction == "spotify_to_yt":
                        if did_yt_search_prev:
                            await asyncio.sleep(random.uniform(YT_SEARCH_DELAY_MIN, YT_SEARCH_DELAY_MAX))
                        query = f"{clean_title_for_search(track.source_title)} {extract_primary_artist(track.source_artist)}".strip()
                        try:
                            raw_candidates = await youtube_client.search_youtube_tracks(query)
                            did_yt_search_prev = True
                        except RuntimeError as exc:
                            # Fatal missing dependency / blocked search should fail the job visibly
                            raise exc
                        except Exception:
                            raw_candidates = []
                            did_yt_search_prev = True
                    else:
                        clean_title = clean_title_for_search(track.source_title)
                        primary = extract_primary_artist(track.source_artist)
                        query = f"{clean_title} {primary}".strip() if primary else clean_title
                        try:
                            raw_candidates = await spotify_client.search_spotify_tracks(
                                query,
                                limit=5,
                                user_access_token=spotify_user_token,
                            )
                        except RuntimeError as exc:
                            msg = str(exc)
                            if any(code in msg for code in ("(401)", "(403)", "(429)", "credentials")):
                                raise exc
                            raw_candidates = []
                        except Exception:
                            raw_candidates = []

                    all_artists = _parse_json_list(track.source_all_artists)
                    ranked = rank_candidates(
                        source_title=track.source_title,
                        source_primary_artist=track.source_artist,
                        source_all_artists=[str(a) for a in all_artists] if all_artists else None,
                        source_duration_sec=track.source_duration_sec,
                        candidates=raw_candidates,
                        direction=job.direction,
                    )
                    top_candidates = [
                        {
                            "id": c["id"],
                            "title": c["title"],
                            "channel": c["channel"],
                            "duration": c.get("duration") or "",
                            "duration_sec": c.get("duration_sec"),
                            "score": c["score"],
                            "url": c.get("url"),
                        }
                        for c in ranked[:TOP_CANDIDATES_LIMIT]
                    ]

                    if top_candidates:
                        best = top_candidates[0]
                        track.matched_id = best["id"]
                        track.confidence = best["score"]
                        track.status = classify_score(best["score"])
                        track.candidates_json = json.dumps(top_candidates)

                        if track.status == "matched":
                            await _upsert_track_cache(
                                db,
                                cache_key=cache_key,
                                direction=job.direction,
                                matched_id=best["id"],
                                duration_sec=best.get("duration_sec") or track.source_duration_sec,
                                matched_title=best["title"],
                                matched_artist=track.source_artist,
                                matched_channel=best["channel"],
                            )
                    else:
                        track.matched_id = None
                        track.confidence = 0.0
                        track.status = "failed"
                        track.candidates_json = "[]"

                completed_so_far += 1
                job.processed_tracks = completed_so_far
                await db.commit()

                event_payload = StreamTrackEvent(
                    event="track",
                    processed=completed_so_far,
                    total=job.total_tracks,
                    track_index=track.track_index,
                    track_id=track.id,
                    title=track.source_title,
                    artist=track.source_artist,
                    duration=format_duration(track.source_duration_sec),
                    matched_id=track.matched_id,
                    confidence=track.confidence,
                    status=track.status,
                    needs_review=track.status == "needs_review",
                    candidates=[CandidateItem(**c) for c in top_candidates],
                ).model_dump()
                stream_broker.publish(job_id, event_payload)

            # Finalize job and pre-build guest links if Spotify -> YouTube
            refreshed_tracks = list((await db.execute(all_tracks_stmt)).scalars().all())
            links = compute_guest_result_links(job.direction, refreshed_tracks)
            if links:
                job.result_links_json = json.dumps(links)
            job.status = "completed"
            await db.commit()

            complete_payload = StreamTrackEvent(
                event="complete",
                processed=job.processed_tracks,
                total=job.total_tracks,
                status="completed",
                result_links=[ExportLink(**item) for item in links],
            ).model_dump()
            stream_broker.publish(job_id, complete_payload)
    except Exception as exc:
        async with AsyncSessionLocal() as err_db:
            job = await err_db.get(ConversionJob, job_id)
            if job is not None:
                job.status = "failed"
                job.error_message = str(exc)
                await err_db.commit()
                stream_broker.publish(
                    job_id,
                    StreamTrackEvent(
                        event="error",
                        processed=job.processed_tracks,
                        total=job.total_tracks,
                        status="failed",
                        error=str(exc),
                    ).model_dump(),
                )
