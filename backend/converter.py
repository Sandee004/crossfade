import asyncio
import json
import random
import uuid
from datetime import datetime, timedelta, timezone
from typing import Any, Optional

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from config import (
    TOP_CANDIDATES_LIMIT,
    YT_SEARCH_DELAY_MAX,
    YT_SEARCH_DELAY_MIN,
)
from database import AsyncSessionLocal
from models import ConversionJob, JobTrack, OAuthToken, TrackCache, utcnow
from schemas import (
    CandidateItem,
    ConvertRequest,
    ExportLink,
    JobTrackOut,
    StreamTrackEvent,
)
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
    normalized: list[ExportLink] = []
    for item in _parse_json_list(raw):
        if not isinstance(item, dict):
            continue
        url = item.get("url") or item.get("yt_music_url") or item.get("youtube_url") or ""
        youtube_url = item.get("youtube_url") or url
        yt_music_url = item.get("yt_music_url") or url
        normalized.append(
            ExportLink(
                part=int(item.get("part", 1)),
                url=url,
                youtube_url=youtube_url,
                yt_music_url=yt_music_url,
                track_count=int(item.get("track_count", 0)),
                item_ids=list(item.get("item_ids") or []),
            )
        )
    return normalized


async def get_valid_google_token(
    db: AsyncSession,
    session_id: Optional[str],
) -> Optional[OAuthToken]:
    """Return a non-expired Google OAuthToken for the session, refreshing if needed."""
    if not session_id:
        return None

    stmt = select(OAuthToken).where(
        OAuthToken.session_id == session_id,
        OAuthToken.provider == "google",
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
        refreshed = await youtube_client.refresh_google_token(token_row.refresh_token)
        token_row.access_token = refreshed["access_token"]
        if refreshed.get("refresh_token"):
            token_row.refresh_token = refreshed["refresh_token"]
        expires_in = int(refreshed.get("expires_in", 3600))
        token_row.expires_at = now + timedelta(seconds=expires_in)
        await db.commit()
        await db.refresh(token_row)

    return token_row


async def create_conversion_job(
    db: AsyncSession,
    payload: ConvertRequest,
) -> ConversionJob:
    """Create a pending ConversionJob + JobTrack rows from an edited manifest or Spotify embed URL."""
    resolved_tracks: list[dict[str, Any]] = []
    playlist_name = (payload.playlist_name or "").strip()
    cover_url = payload.cover_url
    source_url = payload.url

    if payload.tracks and len(payload.tracks) > 0:
        for t in payload.tracks:
            title = t.title.strip()
            if not title:
                continue
            artist = (t.artist or "").strip()
            all_artists = t.all_artists or ([artist] if artist else [])
            resolved_tracks.append(
                {
                    "title": title,
                    "artist": artist,
                    "all_artists": all_artists,
                    "duration_sec": t.duration_sec,
                }
            )
        if not playlist_name:
            playlist_name = (
                "Wrapped / Recap Mix"
                if payload.source_type == "screenshot"
                else "Spotify Playlist"
            )
    elif payload.source_type == "spotify_link" and payload.url:
        playlist = await spotify_client.fetch_spotify_playlist(payload.url)
        source_url = playlist.get("source_url") or payload.url
        if not playlist_name:
            playlist_name = playlist.get("title") or "Spotify Playlist"
        if not cover_url:
            cover_url = playlist.get("cover_url")
        for t in playlist.get("tracks") or []:
            resolved_tracks.append(
                {
                    "title": t["title"],
                    "artist": t.get("artist") or t.get("primary_artist") or "",
                    "all_artists": t.get("all_artists") or [],
                    "duration_sec": t.get("duration_sec"),
                }
            )
    else:
        raise ValueError("Provide either a public Spotify playlist URL or an extracted track list.")

    if not resolved_tracks:
        raise ValueError("No tracks available to convert.")

    job_id = str(uuid.uuid4())
    job = ConversionJob(
        job_id=job_id,
        source_type=payload.source_type,
        source_url=source_url,
        playlist_name=playlist_name,
        cover_url=cover_url,
        status="pending",
        total_tracks=len(resolved_tracks),
        processed_tracks=0,
    )
    db.add(job)

    for idx, track in enumerate(resolved_tracks):
        db.add(
            JobTrack(
                job_id=job_id,
                track_index=idx,
                source_title=track["title"],
                source_artist=track["artist"],
                source_all_artists=json.dumps(track["all_artists"]),
                source_duration_sec=track.get("duration_sec"),
                status="pending",
            )
        )

    await db.commit()
    await db.refresh(job)
    return job


async def compute_guest_result_links(tracks: list[JobTrack]) -> list[dict[str, Any]]:
    """Build chunked Guest output links (resolved YT Music queue + YouTube) for matched tracks."""
    video_ids = [t.matched_id for t in sorted(tracks, key=lambda x: x.track_index) if t.matched_id]
    return await youtube_client.build_guest_watch_links_async(video_ids)


async def recompute_job_result_links(db: AsyncSession, job: ConversionJob) -> list[dict[str, Any]]:
    """Refresh stored result_links_json from current JobTrack matches."""
    stmt = select(JobTrack).where(JobTrack.job_id == job.job_id).order_by(JobTrack.track_index)
    tracks = list((await db.execute(stmt)).scalars().all())
    links = await compute_guest_result_links(tracks)
    if links:
        job.result_links_json = json.dumps(links)
        await db.commit()
    return links


async def refresh_stale_guest_links_if_needed(db: AsyncSession, job: ConversionJob) -> None:
    """Upgrade any stored legacy music.youtube.com/watch_videos links into playable watch+list links."""
    raw_links = _parse_json_list(job.result_links_json)
    if not raw_links:
        return

    has_broken_ytm = any(
        isinstance(item, dict)
        and "music.youtube.com/watch_videos" in str(item.get("yt_music_url") or "")
        for item in raw_links
    )
    if not has_broken_ytm:
        return

    await recompute_job_result_links(db, job)


async def _upsert_track_cache(
    db: AsyncSession,
    *,
    cache_key: str,
    youtube_video_id: str,
    youtube_title: Optional[str],
    youtube_channel: Optional[str],
    duration_sec: Optional[int],
) -> None:
    if not cache_key or not youtube_video_id:
        return
    cached = await db.get(TrackCache, cache_key)
    if cached is None:
        cached = TrackCache(cache_key=cache_key, youtube_video_id=youtube_video_id)
        db.add(cached)
    else:
        cached.youtube_video_id = youtube_video_id

    if youtube_title:
        cached.youtube_title = youtube_title
    if youtube_channel:
        cached.youtube_channel = youtube_channel
    if duration_sec is not None:
        cached.duration_sec = duration_sec
    cached.updated_at = utcnow()


async def update_track_cache_from_swap(
    db: AsyncSession,
    *,
    track: JobTrack,
    matched_id: str,
    matched_candidate: Optional[dict[str, Any]],
) -> None:
    """Persist user-verified swap selection into track_cache for future runs."""
    cache_key = build_cache_key(track.source_artist, track.source_title)
    await _upsert_track_cache(
        db,
        cache_key=cache_key,
        youtube_video_id=matched_id,
        youtube_title=(matched_candidate or {}).get("title"),
        youtube_channel=(matched_candidate or {}).get("channel"),
        duration_sec=(matched_candidate or {}).get("duration_sec") or track.source_duration_sec,
    )


def _candidate_from_cache(cached: TrackCache) -> dict[str, Any]:
    vid = cached.youtube_video_id
    return {
        "id": vid,
        "title": cached.youtube_title or vid,
        "channel": cached.youtube_channel or "Cached Match",
        "duration": format_duration(cached.duration_sec),
        "duration_sec": cached.duration_sec,
        "score": 1.0,
        "url": f"https://www.youtube.com/watch?v={vid}",
    }


async def run_conversion_job(job_id: str) -> None:
    """
    Background worker that resolves pending JobTrack items via SQLite cache + yt-dlp,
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

            did_yt_search_prev = False

            for track in pending_tracks:
                cache_key = build_cache_key(track.source_artist, track.source_title)
                cached = await db.get(TrackCache, cache_key)

                top_candidates: list[dict[str, Any]] = []
                if cached is not None and cached.youtube_video_id:
                    cached_candidate = _candidate_from_cache(cached)
                    top_candidates = [cached_candidate]
                    track.matched_id = cached_candidate["id"]
                    track.confidence = 1.0
                    track.status = "matched"
                    track.candidates_json = json.dumps(top_candidates)
                else:
                    if did_yt_search_prev:
                        await asyncio.sleep(random.uniform(YT_SEARCH_DELAY_MIN, YT_SEARCH_DELAY_MAX))
                    primary_artist = extract_primary_artist(track.source_artist)
                    query = f"{clean_title_for_search(track.source_title)} {primary_artist}".strip()
                    try:
                        raw_candidates = await youtube_client.search_youtube_tracks(query)
                        did_yt_search_prev = True
                    except RuntimeError as exc:
                        raise exc
                    except Exception:
                        raw_candidates = []
                        did_yt_search_prev = True

                    all_artists = _parse_json_list(track.source_all_artists)
                    ranked = rank_candidates(
                        source_title=track.source_title,
                        source_primary_artist=primary_artist or track.source_artist,
                        source_all_artists=[str(a) for a in all_artists] if all_artists else None,
                        source_duration_sec=track.source_duration_sec,
                        candidates=raw_candidates,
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
                                youtube_video_id=best["id"],
                                youtube_title=best["title"],
                                youtube_channel=best["channel"],
                                duration_sec=best.get("duration_sec") or track.source_duration_sec,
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

            refreshed_tracks = list((await db.execute(all_tracks_stmt)).scalars().all())
            links = await compute_guest_result_links(refreshed_tracks)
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
