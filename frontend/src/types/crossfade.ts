export type PageRoute = 'home' | 'studio' | 'archive' | 'engine';
export type InputMode = 'link' | 'screenshot';
export type SourceType = 'spotify_link' | 'screenshot';
export type JobStatus = 'pending' | 'running' | 'completed' | 'failed';
export type TrackStatus = 'pending' | 'matched' | 'needs_review' | 'failed';
export type ExportMode = 'guest' | 'connected';

export interface CandidateMatch {
  id: string;
  title: string;
  channel: string;
  duration: string;
  duration_sec?: number | null;
  score: number;
  url?: string | null;
}

export interface EditableTrack {
  id: string;
  title: string;
  artist: string;
  all_artists?: string[];
  duration?: string;
  duration_sec?: number | null;
}

export interface PreviewResponse {
  title: string;
  cover_url?: string | null;
  track_count: number;
  curator?: string | null;
  source_url: string;
  tracks: {
    title: string;
    artist: string;
    all_artists: string[];
    duration: string;
    duration_sec?: number | null;
  }[];
}

export interface PreviewImageResponse {
  playlist_title: string;
  track_count: number;
  provider?: string | null;
  cached?: boolean;
  tracks: {
    title: string;
    artist: string;
    all_artists: string[];
    duration: string;
    duration_sec?: number | null;
  }[];
}

export interface ExportLink {
  part: number;
  url: string;
  youtube_url: string;
  yt_music_url: string;
  track_count: number;
  item_ids: string[];
}

export interface JobTrackOut {
  id: number;
  track_index: number;
  title: string;
  artist: string;
  duration: string;
  duration_sec?: number | null;
  matched_id?: string | null;
  confidence?: number | null;
  status: TrackStatus;
  needs_review: boolean;
  candidates: CandidateMatch[];
}

export interface JobDetailResponse {
  job_id: string;
  source_type: SourceType;
  source_url?: string | null;
  playlist_name: string;
  cover_url?: string | null;
  status: JobStatus;
  total_tracks: number;
  processed_tracks: number;
  created_at?: string | null;
  error_message?: string | null;
  result_links: ExportLink[];
  tracks: JobTrackOut[];
}

export interface ConvertResponse {
  job_id: string;
  status: JobStatus;
  source_type: SourceType;
  playlist_name: string;
  cover_url?: string | null;
  total_tracks: number;
}

export interface StreamTrackEvent {
  event: 'track' | 'complete' | 'error';
  processed: number;
  total: number;
  track_index?: number | null;
  track_id?: number | null;
  title?: string | null;
  artist?: string | null;
  duration?: string | null;
  matched_id?: string | null;
  confidence?: number | null;
  status?: string | null;
  needs_review?: boolean;
  candidates?: CandidateMatch[];
  result_links?: ExportLink[];
  error?: string | null;
}

export interface SwapResponse {
  job_id: string;
  track_id: number;
  track_index: number;
  matched_id: string;
  confidence: number;
  status: TrackStatus;
  result_links: ExportLink[];
}

export interface ExportResponse {
  job_id: string;
  mode: ExportMode;
  playlist_name: string;
  total_exported: number;
  skipped_count: number;
  playlist_url?: string | null;
  youtube_url?: string | null;
  yt_music_url?: string | null;
  links: ExportLink[];
}

export interface AuthStatusResponse {
  google: {
    connected: boolean;
    configured: boolean;
    account_id?: string | null;
    account_name?: string | null;
  };
  gemini_configured: boolean;
  ai_providers?: string[];
}
