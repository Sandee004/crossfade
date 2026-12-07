import asyncio
import json
from typing import AsyncIterator

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from fastapi.responses import StreamingResponse
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

import converter
from database import AsyncSessionLocal, get_db
from models import ConversionJob, JobTrack
from schemas import (
    ConvertRequest,
    ConvertResponse,
    ExportLink,
    ExportRequest,
    ExportResponse,
    JobDetailResponse,
    StreamTrackEvent,
    SwapRequest,
    SwapResponse,
)
from utils import get_session_id, job_to_detail
import youtube_client

router = APIRouter(tags=["conversion"])


def _job_to_convert_response(job: ConversionJob) -> ConvertResponse:
    return ConvertResponse(
        job_id=job.job_id,
        status=job.status,  # type: ignore[arg-type]
        source_type=job.source_type,  # type: ignore[arg-type]
        playlist_name=job.playlist_name,
        cover_url=job.cover_url,
        total_tracks=job.total_tracks,
    )


@router.post("/api/convert", response_model=ConvertResponse)
async def start_conversion(
    payload: ConvertRequest,
    db: AsyncSession = Depends(get_db),
):
    """Create a conversion job from a Spotify URL or an edited screenshot track list."""
    try:
        job = await converter.create_conversion_job(db, payload)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except RuntimeError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc

    task = asyncio.create_task(converter.run_conversion_job(job.job_id))
    converter.stream_broker.register_task(job.job_id, task)

    return _job_to_convert_response(job)


@router.get("/api/jobs", response_model=list[JobDetailResponse])
async def list_conversion_jobs(
    limit: int = Query(default=25, ge=1, le=100),
    db: AsyncSession = Depends(get_db),
):
    """Return persisted conversion jobs ordered newest first for the Archive view."""
    jobs_stmt = select(ConversionJob).order_by(ConversionJob.created_at.desc()).limit(limit)
    jobs = list((await db.execute(jobs_stmt)).scalars().all())
    if not jobs:
        return []

    job_ids = [j.job_id for j in jobs]
    tracks_stmt = (
        select(JobTrack)
        .where(JobTrack.job_id.in_(job_ids))
        .order_by(JobTrack.job_id, JobTrack.track_index)
    )
    all_tracks = list((await db.execute(tracks_stmt)).scalars().all())
    tracks_by_job: dict[str, list[JobTrack]] = {}
    for tr in all_tracks:
        tracks_by_job.setdefault(tr.job_id, []).append(tr)

    for job in jobs:
        await converter.refresh_stale_guest_links_if_needed(db, job)

    return [job_to_detail(job, tracks_by_job.get(job.job_id, [])) for job in jobs]


@router.get("/api/convert/{job_id}", response_model=JobDetailResponse)
async def get_conversion_job(
    job_id: str,
    db: AsyncSession = Depends(get_db),
):
    job = await db.get(ConversionJob, job_id)
    if job is None:
        raise HTTPException(status_code=404, detail="Conversion job not found.")

    await converter.refresh_stale_guest_links_if_needed(db, job)
    tracks_stmt = select(JobTrack).where(JobTrack.job_id == job_id).order_by(JobTrack.track_index)
    tracks = list((await db.execute(tracks_stmt)).scalars().all())
    return job_to_detail(job, tracks)


@router.post("/api/convert/{job_id}/resume", response_model=ConvertResponse)
async def resume_conversion_job(
    job_id: str,
    db: AsyncSession = Depends(get_db),
):
    """Resume an interrupted or failed conversion job from its next pending track."""
    job = await db.get(ConversionJob, job_id)
    if job is None:
        raise HTTPException(status_code=404, detail="Conversion job not found.")

    if not converter.stream_broker.is_running(job_id) and job.status != "completed":
        pending_stmt = select(JobTrack).where(
            JobTrack.job_id == job_id,
            JobTrack.status == "pending",
        )
        has_pending = (await db.execute(pending_stmt)).first() is not None
        if has_pending:
            job.status = "running"
            job.error_message = None
            await db.commit()
            await db.refresh(job)
            task = asyncio.create_task(converter.run_conversion_job(job_id))
            converter.stream_broker.register_task(job_id, task)

    return _job_to_convert_response(job)


@router.get("/api/convert/{job_id}/stream")
async def stream_conversion_progress(job_id: str):
    """SSE stream emitting live track matching telemetry for the circular progress ring."""
    async with AsyncSessionLocal() as check_db:
        job = await check_db.get(ConversionJob, job_id)
        if job is None:
            raise HTTPException(status_code=404, detail="Conversion job not found.")

    async def event_generator() -> AsyncIterator[str]:
        queue = converter.stream_broker.subscribe(job_id)
        last_sent_index = -1
        try:
            async with AsyncSessionLocal() as snap_db:
                snap_job = await snap_db.get(ConversionJob, job_id)
                if snap_job is None:
                    return

                stmt = (
                    select(JobTrack)
                    .where(JobTrack.job_id == job_id, JobTrack.status != "pending")
                    .order_by(JobTrack.track_index)
                )
                processed_rows = list((await snap_db.execute(stmt)).scalars().all())
                total = snap_job.total_tracks

                for idx, row in enumerate(processed_rows, start=1):
                    track_schema = converter.job_track_to_schema(row)
                    payload = StreamTrackEvent(
                        event="track",
                        processed=idx,
                        total=total,
                        track_index=row.track_index,
                        track_id=row.id,
                        title=row.source_title,
                        artist=row.source_artist,
                        duration=track_schema.duration,
                        matched_id=row.matched_id,
                        confidence=row.confidence,
                        status=row.status,
                        needs_review=row.status == "needs_review",
                        candidates=track_schema.candidates,
                    ).model_dump()
                    last_sent_index = max(last_sent_index, row.track_index)
                    yield f"data: {json.dumps(payload)}\n\n"

                if snap_job.status == "completed" and not converter.stream_broker.is_running(job_id):
                    complete_payload = StreamTrackEvent(
                        event="complete",
                        processed=snap_job.processed_tracks,
                        total=snap_job.total_tracks,
                        status="completed",
                        result_links=converter.parse_result_links(snap_job.result_links_json),
                    ).model_dump()
                    yield f"data: {json.dumps(complete_payload)}\n\n"
                    return

                if snap_job.status == "failed" and not converter.stream_broker.is_running(job_id):
                    err_payload = StreamTrackEvent(
                        event="error",
                        processed=snap_job.processed_tracks,
                        total=snap_job.total_tracks,
                        status="failed",
                        error=snap_job.error_message or "Conversion failed.",
                    ).model_dump()
                    yield f"data: {json.dumps(err_payload)}\n\n"
                    return

            while True:
                try:
                    event_data = await asyncio.wait_for(queue.get(), timeout=15.0)
                except asyncio.TimeoutError:
                    yield ": keep-alive\n\n"
                    continue

                evt_type = event_data.get("event")
                track_idx = event_data.get("track_index")
                if evt_type == "track" and track_idx is not None:
                    if track_idx <= last_sent_index:
                        continue
                    last_sent_index = track_idx

                yield f"data: {json.dumps(event_data)}\n\n"
                if evt_type in ("complete", "error"):
                    break
        finally:
            converter.stream_broker.unsubscribe(job_id, queue)

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )


@router.post("/api/convert/{job_id}/swap", response_model=SwapResponse)
async def swap_track_match(
    job_id: str,
    payload: SwapRequest,
    db: AsyncSession = Depends(get_db),
):
    """Replace a flagged track's matched_id with a user-selected candidate and refresh Guest links."""
    job = await db.get(ConversionJob, job_id)
    if job is None:
        raise HTTPException(status_code=404, detail="Conversion job not found.")

    if payload.track_id is None and payload.track_index is None:
        raise HTTPException(status_code=400, detail="Provide either track_id or track_index.")

    if payload.track_id is not None:
        stmt = select(JobTrack).where(JobTrack.job_id == job_id, JobTrack.id == payload.track_id)
    else:
        stmt = select(JobTrack).where(JobTrack.job_id == job_id, JobTrack.track_index == payload.track_index)

    track = (await db.execute(stmt)).scalar_one_or_none()
    if track is None:
        raise HTTPException(status_code=404, detail="Track not found for this conversion job.")

    candidates = converter._parse_json_list(track.candidates_json)
    selected_cand = next(
        (c for c in candidates if isinstance(c, dict) and c.get("id") == payload.matched_id),
        None,
    )
    new_confidence = float(selected_cand["score"]) if selected_cand and "score" in selected_cand else 1.0
    new_confidence = round(max(new_confidence, 0.96), 4)

    track.matched_id = payload.matched_id
    track.confidence = new_confidence
    track.status = "matched"

    await converter.update_track_cache_from_swap(
        db,
        track=track,
        matched_id=payload.matched_id,
        matched_candidate=selected_cand,
    )
    await db.commit()
    await db.refresh(track)

    links = await converter.recompute_job_result_links(db, job)

    return SwapResponse(
        job_id=job_id,
        track_id=track.id,
        track_index=track.track_index,
        matched_id=track.matched_id or payload.matched_id,
        confidence=track.confidence or new_confidence,
        status=track.status,  # type: ignore[arg-type]
        result_links=converter.parse_result_links(json.dumps(links)),
    )


@router.post("/api/convert/{job_id}/export", response_model=ExportResponse)
async def export_conversion_job(
    job_id: str,
    payload: ExportRequest,
    request: Request,
    db: AsyncSession = Depends(get_db),
):
    """Return chunked Guest links (YouTube & YT Music) OR save playlist via Google OAuth."""
    job = await db.get(ConversionJob, job_id)
    if job is None:
        raise HTTPException(status_code=404, detail="Conversion job not found.")

    tracks_stmt = select(JobTrack).where(JobTrack.job_id == job_id).order_by(JobTrack.track_index)
    tracks = list((await db.execute(tracks_stmt)).scalars().all())
    matched_ids = [t.matched_id for t in tracks if t.matched_id]
    if not matched_ids:
        raise HTTPException(status_code=400, detail="No matched tracks are available to export yet.")

    playlist_title = (payload.playlist_name or job.playlist_name or "Crossfade Playlist").strip()

    if payload.mode == "guest":
        links = await youtube_client.build_guest_watch_links_async(matched_ids)
        job.result_links_json = json.dumps(links)
        await db.commit()
        return ExportResponse(
            job_id=job.job_id,
            mode="guest",
            playlist_name=playlist_title,
            total_exported=len(matched_ids),
            skipped_count=len(tracks) - len(matched_ids),
            playlist_url=links[0]["yt_music_url"] if links else None,
            youtube_url=links[0]["youtube_url"] if links else None,
            yt_music_url=links[0]["yt_music_url"] if links else None,
            links=converter.parse_result_links(json.dumps(links)),
        )

    # Connected Mode via Google OAuth 2.0 + YouTube Data API v3
    session_id = get_session_id(request)
    token_row = await converter.get_valid_google_token(db, session_id)
    if token_row is None:
        raise HTTPException(
            status_code=401,
            detail="Google account is not connected. Authorize via GET /auth/google first.",
        )

    privacy = "public" if payload.public else "unlisted"
    try:
        created = await youtube_client.create_youtube_playlist(
            access_token=token_row.access_token,
            title=playlist_title,
            video_ids=matched_ids,
            privacy_status=privacy,
        )
    except Exception as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc

    link_entry = {
        "part": 1,
        "url": created["yt_music_url"],
        "youtube_url": created["youtube_url"],
        "yt_music_url": created["yt_music_url"],
        "track_count": created["added_count"],
        "item_ids": matched_ids,
    }
    job.result_links_json = json.dumps([link_entry])
    await db.commit()

    return ExportResponse(
        job_id=job.job_id,
        mode="connected",
        playlist_name=playlist_title,
        total_exported=created["added_count"],
        skipped_count=created.get("skipped_count", 0) + (len(tracks) - len(matched_ids)),
        playlist_url=created["yt_music_url"],
        youtube_url=created["youtube_url"],
        yt_music_url=created["yt_music_url"],
        links=[ExportLink(**link_entry)],
    )
