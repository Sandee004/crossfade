export type Platform = 'spotify' | 'youtube';
export type Direction = 'spotify_to_yt' | 'yt_to_spotify';
export type JobStatus = 'pending' | 'running' | 'completed' | 'failed';
export type TrackStatus = 'pending' | 'matched' | 'needs_review' | 'failed';
export type ExportMode = 'guest' | 'connected';

export interface CandidateItem {
  id: string;
  title: string;
  channel: string;
  duration: string;
  duration_sec?: number | null;
  score: number;
  url?: string | null;
}

export interface PreviewTrack {
  title: string;
  artist: string;
  duration: string;
  duration_sec?: number | null;
}

export interface PreviewResponse {
  title: string;
  cover_url?: string | null;
  track_count: number;
  direction: Direction;
  curator?: string | null;
  source_url: string;
  tracks_preview: PreviewTrack[];
}

export interface ConvertResponse {
  job_id: string;
  status: JobStatus;
  direction: Direction;
  playlist_name?: string | null;
  cover_url?: string | null;
  total_tracks: number;
}

export interface ExportLink {
  part: number;
  url: string;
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
  candidates: CandidateItem[];
}

export interface JobDetailResponse {
  job_id: string;
  direction: Direction;
  source_url: string;
  playlist_name?: string | null;
  cover_url?: string | null;
  status: JobStatus;
  total_tracks: number;
  processed_tracks: number;
  error_message?: string | null;
  result_links: ExportLink[];
  tracks: JobTrackOut[];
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
  candidates?: CandidateItem[];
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
  direction: Direction;
  playlist_name: string;
  total_exported: number;
  skipped_count: number;
  playlist_url?: string | null;
  links: ExportLink[];
}

export interface AuthProviderStatus {
  connected: boolean;
  configured: boolean;
  account_id?: string | null;
  account_name?: string | null;
}

export interface AuthStatusResponse {
  google: AuthProviderStatus;
  spotify: AuthProviderStatus;
}
