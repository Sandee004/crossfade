from typing import Literal, Optional
from pydantic import BaseModel, Field

SourceType = Literal["spotify_link", "screenshot"]
JobStatus = Literal["pending", "running", "completed", "failed"]
TrackStatus = Literal["pending", "matched", "needs_review", "failed"]
ExportMode = Literal["guest", "connected"]


class CandidateItem(BaseModel):
    id: str
    title: str
    channel: str
    duration: str = ""
    duration_sec: Optional[int] = None
    score: float
    url: Optional[str] = None


class InputTrack(BaseModel):
    title: str = Field(..., min_length=1)
    artist: str = Field(default="")
    all_artists: list[str] = Field(default_factory=list)
    duration: str = ""
    duration_sec: Optional[int] = None


class PreviewRequest(BaseModel):
    url: str = Field(..., min_length=5, description="Public Spotify playlist URL")


class PreviewResponse(BaseModel):
    title: str
    cover_url: Optional[str] = None
    track_count: int
    curator: Optional[str] = None
    source_url: str
    tracks: list[InputTrack] = Field(default_factory=list)


class PreviewImageResponse(BaseModel):
    playlist_title: str
    track_count: int
    provider: Optional[str] = None
    cached: bool = False
    tracks: list[InputTrack] = Field(default_factory=list)


class ConvertRequest(BaseModel):
    source_type: SourceType = "spotify_link"
    url: Optional[str] = None
    playlist_name: Optional[str] = None
    cover_url: Optional[str] = None
    tracks: Optional[list[InputTrack]] = None


class ConvertResponse(BaseModel):
    job_id: str
    status: JobStatus
    source_type: SourceType
    playlist_name: str
    cover_url: Optional[str] = None
    total_tracks: int


class ExportLink(BaseModel):
    part: int
    url: str  # primary URL (YouTube)
    youtube_url: str
    yt_music_url: str
    track_count: int
    item_ids: list[str] = Field(default_factory=list)


class JobTrackOut(BaseModel):
    id: int
    track_index: int
    title: str
    artist: str
    duration: str = ""
    duration_sec: Optional[int] = None
    matched_id: Optional[str] = None
    confidence: Optional[float] = None
    status: TrackStatus
    needs_review: bool = False
    candidates: list[CandidateItem] = Field(default_factory=list)


class JobDetailResponse(BaseModel):
    job_id: str
    source_type: SourceType
    source_url: Optional[str] = None
    playlist_name: str
    cover_url: Optional[str] = None
    status: JobStatus
    total_tracks: int
    processed_tracks: int
    created_at: Optional[str] = None
    error_message: Optional[str] = None
    result_links: list[ExportLink] = Field(default_factory=list)
    tracks: list[JobTrackOut] = Field(default_factory=list)


class StreamTrackEvent(BaseModel):
    event: Literal["track", "complete", "error"] = "track"
    processed: int
    total: int
    track_index: Optional[int] = None
    track_id: Optional[int] = None
    title: Optional[str] = None
    artist: Optional[str] = None
    duration: Optional[str] = None
    matched_id: Optional[str] = None
    confidence: Optional[float] = None
    status: Optional[str] = None
    needs_review: bool = False
    candidates: list[CandidateItem] = Field(default_factory=list)
    result_links: list[ExportLink] = Field(default_factory=list)
    error: Optional[str] = None


class SwapRequest(BaseModel):
    track_id: Optional[int] = None
    track_index: Optional[int] = None
    matched_id: str = Field(..., min_length=1)


class SwapResponse(BaseModel):
    job_id: str
    track_id: int
    track_index: int
    matched_id: str
    confidence: float
    status: TrackStatus
    result_links: list[ExportLink] = Field(default_factory=list)


class ExportRequest(BaseModel):
    mode: ExportMode = "guest"
    playlist_name: Optional[str] = None
    public: bool = False


class ExportResponse(BaseModel):
    job_id: str
    mode: ExportMode
    playlist_name: str
    total_exported: int
    skipped_count: int = 0
    playlist_url: Optional[str] = None
    youtube_url: Optional[str] = None
    yt_music_url: Optional[str] = None
    links: list[ExportLink] = Field(default_factory=list)


class AuthProviderStatus(BaseModel):
    connected: bool
    configured: bool
    account_id: Optional[str] = None
    account_name: Optional[str] = None


class AuthStatusResponse(BaseModel):
    google: AuthProviderStatus
    gemini_configured: bool
    ai_providers: list[str] = Field(default_factory=list)
