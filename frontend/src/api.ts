import type {
  AuthStatusResponse,
  ConvertResponse,
  Direction,
  ExportMode,
  ExportResponse,
  JobDetailResponse,
  Platform,
  PreviewResponse,
  StreamTrackEvent,
  SwapResponse,
} from './types';

const API_BASE = (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/+$/, '');

export function directionFromPlatform(source: Platform): Direction {
  return source === 'spotify' ? 'spotify_to_yt' : 'yt_to_spotify';
}

export function platformFromDirection(direction: Direction): Platform {
  return direction === 'spotify_to_yt' ? 'spotify' : 'youtube';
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
    let detail = `Request failed (${response.status})`;
    try {
      const data = await response.json();
      if (typeof data?.detail === 'string') {
        detail = data.detail;
      }
    } catch {
      // keep fallback detail
    }
    throw new Error(detail);
  }

  return (await response.json()) as T;
}

export function getAuthStatus(): Promise<AuthStatusResponse> {
  return requestJson<AuthStatusResponse>('/auth/status');
}

export function logoutAuth(provider?: 'google' | 'spotify'): Promise<{ status: string; provider: string }> {
  const query = provider ? `?provider=${encodeURIComponent(provider)}` : '';
  return requestJson(`/auth/logout${query}`, { method: 'POST' });
}

export function getOAuthConnectUrl(provider: 'google' | 'spotify'): string {
  const redirectTo = encodeURIComponent(window.location.origin);
  return `${API_BASE}/auth/${provider}?redirect_to=${redirectTo}`;
}

export function previewPlaylist(url: string, direction?: Direction): Promise<PreviewResponse> {
  return requestJson<PreviewResponse>('/api/preview', {
    method: 'POST',
    body: JSON.stringify({ url, direction }),
  });
}

export function startConversion(
  url: string,
  direction?: Direction,
  playlistName?: string
): Promise<ConvertResponse> {
  return requestJson<ConvertResponse>('/api/convert', {
    method: 'POST',
    body: JSON.stringify({ url, direction, playlist_name: playlistName }),
  });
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
