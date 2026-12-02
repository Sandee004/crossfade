export type Platform = 'spotify' | 'youtube';

export type AuthMode = 'guest' | 'connected';

export type ConversionStage = 'idle' | 'converting' | 'complete';

export type TrackStatus = 'matched' | 'review' | 'unmatched';

export interface ConnectedAccounts {
  spotify: boolean;
  youtube: boolean;
  displayName: string;
  handle: string;
}

export interface AlternativeCandidate {
  id: string;
  title: string;
  channelOrArtist: string;
  duration: string;
  note: string;
  videoId: string;
}

export interface TrackItem {
  id: string;
  index: number;
  title: string;
  artist: string;
  album: string;
  duration: string;
  durationSec: number;
  status: TrackStatus;
  matchedTitle: string;
  matchedChannelOrArtist: string;
  reviewReason?: string;
  videoId: string;
  alternatives?: AlternativeCandidate[];
  resolved?: boolean;
  removed?: boolean;
}

export interface SamplePlaylist {
  id: string;
  title: string;
  curator: string;
  sourcePlatform: Platform;
  url: string;
  coverUrl: string;
  cropTight?: boolean;
  description: string;
  totalDuration: string;
  trackCount: number;
  tracks: TrackItem[];
}

export interface GuestLinkPart {
  partNumber: number;
  startIndex: number;
  endIndex: number;
  trackCount: number;
  url: string;
  durationLabel: string;
}

export interface ConversionResult {
  id: string;
  playlistTitle: string;
  curator: string;
  coverUrl: string;
  cropTight?: boolean;
  sourcePlatform: Platform;
  targetPlatform: Platform;
  sourceUrl: string;
  savedToLibrary: boolean;
  targetPlaylistUrl: string;
  guestParts: GuestLinkPart[];
  tracks: TrackItem[];
  elapsedSeconds: number;
  createdAt: string;
}
