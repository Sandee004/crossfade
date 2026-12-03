import type {
  AuthStatusResponse,
  ConvertResponse,
  EditableTrack,
  ExportMode,
  ExportResponse,
  JobDetailResponse,
  PreviewImageResponse,
  PreviewResponse,
  SourceType,
  StreamTrackEvent,
  SwapResponse,
} from '../types/crossfade';

const API_BASE = (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/+$/, '');

export class ApiHttpError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function parseErrorDetail(response: Response): Promise<string> {
  let detail = `Request failed (${response.status})`;
  try {
    const data = await response.json();
    if (typeof data?.detail === 'string') {
      detail = data.detail;
    }
  } catch {
    // keep default detail
  }
  return detail;
}

async function requestJson<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API_BASE}${path}`, {
    credentials: 'include',
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
  });

  if (!response.ok) {
    throw new ApiHttpError(response.status, await parseErrorDetail(response));
  }
  return (await response.json()) as T;
}

export function getAuthStatus(): Promise<AuthStatusResponse> {
  return requestJson<AuthStatusResponse>('/auth/status');
}

export function logoutGoogle(): Promise<{ status: string; provider: string }> {
  return requestJson('/auth/logout', { method: 'POST' });
}

export function getGoogleConnectUrl(): string {
  const redirectTo = encodeURIComponent(window.location.origin);
  return `${API_BASE}/auth/google?redirect_to=${redirectTo}`;
}

export function previewSpotifyLink(url: string): Promise<PreviewResponse> {
  return requestJson<PreviewResponse>('/api/preview', {
    method: 'POST',
    body: JSON.stringify({ url }),
  });
}

export async function previewScreenshotImage(file: File): Promise<PreviewImageResponse> {
  const formData = new FormData();
  formData.append('file', file);

  const response = await fetch(`${API_BASE}/api/preview-image`, {
    method: 'POST',
    credentials: 'include',
    body: formData,
  });

  if (!response.ok) {
    throw new ApiHttpError(response.status, await parseErrorDetail(response));
  }
  return (await response.json()) as PreviewImageResponse;
}

export function startConversionJob(params: {
  sourceType: SourceType;
  url?: string;
  playlistName?: string;
  coverUrl?: string | null;
  tracks: EditableTrack[];
}): Promise<ConvertResponse> {
  return requestJson<ConvertResponse>('/api/convert', {
    method: 'POST',
    body: JSON.stringify({
      source_type: params.sourceType,
      url: params.url || null,
      playlist_name: params.playlistName || null,
      cover_url: params.coverUrl || null,
      tracks: params.tracks.map((t) => ({
        title: t.title,
        artist: t.artist,
        all_artists: t.all_artists ?? (t.artist ? [t.artist] : []),
        duration: t.duration ?? '',
        duration_sec: t.duration_sec ?? null,
      })),
    }),
  });
}

export function listArchiveJobs(limit = 30): Promise<JobDetailResponse[]> {
  return requestJson<JobDetailResponse[]>(`/api/jobs?limit=${limit}`);
}

export function getConversionJob(jobId: string): Promise<JobDetailResponse> {
  return requestJson<JobDetailResponse>(`/api/convert/${encodeURIComponent(jobId)}`);
}

export function resumeConversionJob(jobId: string): Promise<ConvertResponse> {
  return requestJson<ConvertResponse>(`/api/convert/${encodeURIComponent(jobId)}/resume`, {
    method: 'POST',
  });
}

export function swapTrackMatch(
  jobId: string,
  trackIndex: number,
  matchedId: string
): Promise<SwapResponse> {
  return requestJson<SwapResponse>(`/api/convert/${encodeURIComponent(jobId)}/swap`, {
    method: 'POST',
    body: JSON.stringify({ track_index: trackIndex, matched_id: matchedId }),
  });
}

export function exportConversionJob(
  jobId: string,
  mode: ExportMode,
  playlistName?: string,
  isPublic = false
): Promise<ExportResponse> {
  return requestJson<ExportResponse>(`/api/convert/${encodeURIComponent(jobId)}/export`, {
    method: 'POST',
    body: JSON.stringify({ mode, playlist_name: playlistName, public: isPublic }),
  });
}

export function subscribeConversionStream(
  jobId: string,
  handlers: {
    onEvent: (event: StreamTrackEvent) => void;
    onConnectionError: () => void;
  }
): () => void {
  const source = new EventSource(
    `${API_BASE}/api/convert/${encodeURIComponent(jobId)}/stream`,
    { withCredentials: true }
  );

  let closed = false;

  source.onmessage = (msg) => {
    try {
      const payload = JSON.parse(msg.data) as StreamTrackEvent;
      handlers.onEvent(payload);
      if (payload.event === 'complete' || payload.event === 'error') {
        closed = true;
        source.close();
      }
    } catch {
      // ignore malformed event chunk
    }
  };

  source.onerror = () => {
    if (!closed) {
      closed = true;
      source.close();
      handlers.onConnectionError();
    }
  };

  return () => {
    if (!closed) {
      closed = true;
      source.close();
    }
  };
}
