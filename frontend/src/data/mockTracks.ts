export type Platform = 'spotify' | 'youtube';

export interface CandidateMatch {
  id: string;
  title: string;
  channel: string;
  duration: string;
  score: number;
}

export interface TrackItem {
  id: string;
  title: string;
  artist: string;
  duration: string;
  youtubeId: string;
  confidence: number;
  needsReview?: boolean;
  selectedCandidateId?: string;
  candidates?: CandidateMatch[];
}

export interface DemoPlaylist {
  id: string;
  name: string;
  curator: string;
  source: Platform;
  url: string;
  coverUrl: string;
  tracks: TrackItem[];
}

export const DEMO_PLAYLISTS: Record<Platform, DemoPlaylist> = {
  spotify: {
    id: 'sp-afro-late-night',
    name: 'Lagos After Hours',
    curator: 'Sandee',
    source: 'spotify',
    url: 'https://open.spotify.com/playlist/37i9dQZF1DX0XUsuxWHRQd',
    coverUrl:
      'https://images.unsplash.com/photo-1614613535308-eb5fbd3d2c17?auto=format&fit=crop&w=400&q=80',
    tracks: [
      { id: 't1', title: 'Last Last', artist: 'Burna Boy', duration: '2:52', youtubeId: '421w1j87fEM', confidence: 0.98 },
      { id: 't2', title: 'Essence (feat. Tems)', artist: 'Wizkid', duration: '4:09', youtubeId: 'jipQpjUA_o8', confidence: 0.96 },
      { id: 't3', title: 'Free Mind', artist: 'Tems', duration: '4:07', youtubeId: 'e8GzTXRAJ30', confidence: 0.95 },
      { id: 't4', title: 'Calm Down', artist: 'Rema', duration: '3:39', youtubeId: 'CQLsdm1ZYAw', confidence: 0.97 },
      {
        id: 't5',
        title: 'Joha',
        artist: 'Asake',
        duration: '2:28',
        youtubeId: 'h2g4k3m9x1P',
        confidence: 0.69,
        needsReview: true,
        selectedCandidateId: 'c1',
        candidates: [
          { id: 'c1', title: 'Asake - Joha (Official Audio)', channel: 'Asake - Topic', duration: '2:28', score: 0.94 },
          { id: 'c2', title: 'Asake - Joha (Official Video)', channel: 'Asake', duration: '2:51', score: 0.89 },
          { id: 'c3', title: 'Asake - Joha (Live at O2 Brixton)', channel: 'Live Sessions', duration: '4:12', score: 0.61 },
        ],
      },
      { id: 't6', title: 'Rush', artist: 'Ayra Starr', duration: '3:05', youtubeId: 'crtQSTYWtqE', confidence: 0.96 },
      { id: 't7', title: 'Peru', artist: 'Fireboy DML', duration: '3:07', youtubeId: 'pekzpzNCNDQ', confidence: 0.94 },
      { id: 't8', title: 'Sability', artist: 'Ayra Starr', duration: '2:46', youtubeId: 'v8Y2f0d9wQ1', confidence: 0.92 },
      {
        id: 't9',
        title: 'Buga (Lo Lo Lo)',
        artist: 'Kizz Daniel & Tekno',
        duration: '3:03',
        youtubeId: 'bLF90M96m2Q',
        confidence: 0.71,
        needsReview: true,
        selectedCandidateId: 'c4',
        candidates: [
          { id: 'c4', title: 'Kizz Daniel, Tekno - Buga (Official Audio)', channel: 'Kizz Daniel - Topic', duration: '3:03', score: 0.95 },
          { id: 'c5', title: 'Kizz Daniel - Buga (Slowed + Reverb)', channel: 'Vibe Vault', duration: '3:41', score: 0.64 },
        ],
      },
      { id: 't10', title: 'Soweto', artist: 'Victony & Tempoe', duration: '2:28', youtubeId: 'n3B7k2p1L0A', confidence: 0.95 },
      { id: 't11', title: 'Unavailable', artist: 'Davido feat. Musa Keys', duration: '2:49', youtubeId: 'OSBan_sH_b8', confidence: 0.97 },
      { id: 't12', title: 'Me & U', artist: 'Tems', duration: '3:12', youtubeId: '1JltlSJH5bY', confidence: 0.96 },
    ],
  },
  youtube: {
    id: 'yt-focus-tape',
    name: 'Late Night Coding & Analog Synths',
    curator: 'YouTube Mix',
    source: 'youtube',
    url: 'https://www.youtube.com/playlist?list=PLx0sYbCqOb8TBPRdmBHs5Iftvv9TPboYG',
    coverUrl:
      'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?auto=format&fit=crop&w=400&q=80',
    tracks: [
      { id: 'y1', title: 'Resonance', artist: 'HOME', duration: '3:32', youtubeId: '8GW6sLrK40k', confidence: 0.99 },
      { id: 'y2', title: 'Nightcall', artist: 'Kavinsky', duration: '4:18', youtubeId: 'MV_3Dpw-BRY', confidence: 0.97 },
      { id: 'y3', title: 'Midnight City', artist: 'M83', duration: '4:03', youtubeId: 'dX3k_QDnzHE', confidence: 0.96 },
      { id: 'y4', title: 'A Real Hero', artist: 'College & Electric Youth', duration: '4:27', youtubeId: '-DSVDcw6iW8', confidence: 0.94 },
      {
        id: 'y5',
        title: 'Veridis Quo [HQ Remaster]',
        artist: 'Daft Punk',
        duration: '5:45',
        youtubeId: 'TCd6PfxOy0Y',
        confidence: 0.72,
        needsReview: true,
        selectedCandidateId: 'yc1',
        candidates: [
          { id: 'yc1', title: 'Veridis Quo — Daft Punk (Discovery)', channel: 'Spotify Official', duration: '5:45', score: 0.98 },
          { id: 'yc2', title: 'Veridis Quo (Piano Cover)', channel: 'Acoustic Lab', duration: '5:12', score: 0.62 },
        ],
      },
      { id: 'y6', title: 'Chamber of Reflection', artist: 'Mac DeMarco', duration: '3:51', youtubeId: 'NY8IS0ssnXQ', confidence: 0.95 },
      { id: 'y7', title: 'After Dark', artist: 'Mr.Kitty', duration: '4:17', youtubeId: 'sVx1mJDeUjY', confidence: 0.96 },
      { id: 'y8', title: 'Nangs', artist: 'Tame Impala', duration: '1:47', youtubeId: '6r7V5g2c1a0', confidence: 0.93 },
      { id: 'y9', title: 'Time', artist: 'Hans Zimmer', duration: '4:35', youtubeId: 'RxabLA7UQ9k', confidence: 0.97 },
      { id: 'y10', title: 'Genesis', artist: 'Grimes', duration: '4:15', youtubeId: '1FH-q0I1fJY', confidence: 0.95 },
    ],
  },
};
