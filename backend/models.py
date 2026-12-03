from datetime import datetime, timezone
from typing import Optional
from sqlalchemy import DateTime, Float, ForeignKey, Integer, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship
from database import Base


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class TrackCache(Base):
    """Caches resolved artist::title -> YouTube video ID mappings to avoid duplicate searches."""

    __tablename__ = "track_cache"

    cache_key: Mapped[str] = mapped_column(String, primary_key=True)
    youtube_video_id: Mapped[str] = mapped_column(String, nullable=False, index=True)
    youtube_title: Mapped[Optional[str]] = mapped_column(String, nullable=True)
    youtube_channel: Mapped[Optional[str]] = mapped_column(String, nullable=True)
    duration_sec: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False
    )


class ImageCache(Base):
    """Caches SHA-256 hashed screenshot Vision extractions so identical uploads cost 0 extra calls."""

    __tablename__ = "image_cache"

    image_hash: Mapped[str] = mapped_column(String(64), primary_key=True)
    playlist_title: Mapped[str] = mapped_column(String, nullable=False)
    tracks_json: Mapped[str] = mapped_column(Text, nullable=False)
    provider: Mapped[str] = mapped_column(String, nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, nullable=False
    )


class ConversionJob(Base):
    """Tracks each Spotify-link or Screenshot-to-YouTube conversion run."""

    __tablename__ = "conversion_jobs"

    job_id: Mapped[str] = mapped_column(String, primary_key=True)
    source_type: Mapped[str] = mapped_column(String, nullable=False)  # spotify_link | screenshot
    source_url: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    playlist_name: Mapped[str] = mapped_column(String, nullable=False)
    cover_url: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    status: Mapped[str] = mapped_column(
        String, nullable=False, default="pending"
    )  # pending | running | completed | failed
    total_tracks: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    processed_tracks: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    result_links_json: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    error_message: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False
    )

    tracks: Mapped[list["JobTrack"]] = relationship(
        "JobTrack",
        back_populates="job",
        cascade="all, delete-orphan",
        order_by="JobTrack.track_index",
    )


class JobTrack(Base):
    """Stores per-track matching status, confidence, and top 3 YouTube candidates."""

    __tablename__ = "job_tracks"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    job_id: Mapped[str] = mapped_column(
        String, ForeignKey("conversion_jobs.job_id", ondelete="CASCADE"), nullable=False, index=True
    )
    track_index: Mapped[int] = mapped_column(Integer, nullable=False)
    source_title: Mapped[str] = mapped_column(String, nullable=False)
    source_artist: Mapped[str] = mapped_column(String, nullable=False)
    source_all_artists: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    source_duration_sec: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    matched_id: Mapped[Optional[str]] = mapped_column(String, nullable=True)
    confidence: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    status: Mapped[str] = mapped_column(
        String, nullable=False, default="pending"
    )  # pending | matched | needs_review | failed
    candidates_json: Mapped[Optional[str]] = mapped_column(Text, nullable=True)

    job: Mapped["ConversionJob"] = relationship("ConversionJob", back_populates="tracks")


class OAuthToken(Base):
    """Stores Google OAuth credentials per browser session for YouTube library saving."""

    __tablename__ = "oauth_tokens"
    __table_args__ = (UniqueConstraint("session_id", "provider", name="uq_session_provider"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    session_id: Mapped[str] = mapped_column(String, nullable=False, index=True)
    provider: Mapped[str] = mapped_column(String, nullable=False, default="google")
    access_token: Mapped[str] = mapped_column(Text, nullable=False)
    refresh_token: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    token_type: Mapped[Optional[str]] = mapped_column(String, nullable=True)
    scope: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    expires_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    account_id: Mapped[Optional[str]] = mapped_column(String, nullable=True)
    account_name: Mapped[Optional[str]] = mapped_column(String, nullable=True)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False
    )
