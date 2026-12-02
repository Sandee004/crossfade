import { useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  ListMusic,
  RefreshCw,
  RotateCcw,
  Trash2,
  XCircle,
} from 'lucide-react';
import type {
  AlternativeCandidate,
  ConnectedAccounts,
  ConversionResult,
  TrackItem,
} from '../types';
import { buildGuestYouTubeParts } from '../data/playlists';
import { SpotifyLogo, YouTubeLogo } from './BrandMarks';
import { PlaylistArtwork } from './PlaylistArtwork';

interface ConversionResultsProps {
  result: ConversionResult;
  accounts: ConnectedAccounts;
  onReset: () => void;
  onSaveGuestResultToLibrary: () => void;
  onResolveTrack: (trackId: string, candidate: AlternativeCandidate) => void;
  onToggleRemoveTrack: (trackId: string) => void;
}

type TrackFilter = 'review' | 'matched' | 'all';

export function ConversionResults({
  result,
  accounts,
  onReset,
  onSaveGuestResultToLibrary,
  onResolveTrack,
  onToggleRemoveTrack,
}: ConversionResultsProps) {
  const reviewCount = useMemo(
    () =>
      result.tracks.filter(
        (t) => !t.removed && (t.status === 'review' || t.status === 'unmatched') && !t.resolved
      ).length,
    [result.tracks]
  );

  const matchedCount = useMemo(
    () =>
      result.tracks.filter(
        (t) => !t.removed && (t.status === 'matched' || t.resolved)
      ).length,
    [result.tracks]
  );

  const [filter, setFilter] = useState<TrackFilter>(() =>
    reviewCount > 0 ? 'review' : 'all'
  );
  const [expandedTrackId, setExpandedTrackId] = useState<string | null>(() => {
    const firstReview = result.tracks.find(
      (t) => !t.removed && (t.status === 'review' || t.status === 'unmatched') && !t.resolved
    );
    return firstReview?.id ?? null;
  });
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const liveGuestParts = useMemo(
    () => buildGuestYouTubeParts(result.tracks),
    [result.tracks]
  );

  const filteredTracks = useMemo(() => {
    if (filter === 'review') {
      return result.tracks.filter(
        (t) => t.status === 'review' || t.status === 'unmatched' || t.resolved
      );
    }
    if (filter === 'matched') {
      return result.tracks.filter((t) => !t.removed && (t.status === 'matched' || t.resolved));
    }
    return result.tracks;
  }, [filter, result.tracks]);

  const handleCopy = (key: string, text: string) => {
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(text).catch(() => {
        // Clipboard permission fallback ignored safely
      });
    }
    setCopiedId(key);
    window.setTimeout(() => {
      setCopiedId((prev) => (prev === key ? null : prev));
    }, 1800);
  };

  const targetName = result.targetPlatform === 'youtube' ? 'YouTube' : 'Spotify';
  const sourceName = result.sourcePlatform === 'youtube' ? 'YouTube' : 'Spotify';

  const tracklistPlainText = useMemo(
    () =>
      result.tracks
        .filter((t) => !t.removed && t.status !== 'unmatched')
        .map((t, idx) => `${idx + 1}. ${t.title} — ${t.artist}`)
        .join('\n'),
    [result.tracks]
  );

  return (
    <motion.div
      key="results-stage"
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -12 }}
      transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
      className="w-full"
    >
      {/* Primary Result Summary Card */}
      <div className="rounded-2xl border border-black/[0.09] bg-[#FFFFFF] p-6 sm:p-8 dark:border-white/[0.09] dark:bg-[#141418]">
        <div className="flex flex-col gap-6 md:flex-row md:items-start md:justify-between">
          {/* Left: Artwork + Title + Clean Unboxed Metadata */}
          <div className="flex items-start gap-5 min-w-0">
            <PlaylistArtwork
              src={result.coverUrl}
              alt={`${result.playlistTitle} artwork`}
              title={result.playlistTitle}
              cropTight={result.cropTight}
              className="h-20 w-20 shrink-0 rounded-xl sm:h-24 sm:w-24"
            />
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-xs font-medium text-[#5A5A66] dark:text-[#9A9AA8]">
                <CheckCircle2
                  className="h-4 w-4 shrink-0 text-[#15803D] dark:text-[#1DB954]"
                  aria-hidden="true"
                />
                <span>
                  {result.savedToLibrary
                    ? `Saved to ${accounts.displayName}’s ${targetName} library`
                    : result.targetPlatform === 'youtube'
                    ? 'Instant-play YouTube queue ready'
                    : 'Track matches ready for Spotify'}
                </span>
              </div>

              <h2 className="mt-1.5 font-display text-2xl font-semibold tracking-tight text-[#111114] sm:text-3xl dark:text-[#F5F5F7]">
                {result.playlistTitle}
              </h2>

              <div className="mt-2 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[#5A5A66] dark:text-[#9A9AA8]">
                <span className="inline-flex items-center gap-1.5 font-medium text-[#111114] dark:text-[#D8D8E2]">
                  {sourceName}
                  <ArrowRight className="h-3 w-3" aria-hidden="true" />
                  {targetName}
                </span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">
                  {matchedCount} of {result.tracks.length} matched
                </span>
                {reviewCount > 0 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-medium text-[#B45309] dark:text-[#F59E0B]">
                      {reviewCount} need review
                    </span>
                  </>
                )}
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">
                  {result.elapsedSeconds.toFixed(1)}s
                </span>
              </div>
            </div>
          </div>

          {/* Right: Reset / Convert Another */}
          <button
            type="button"
            onClick={onReset}
            className="inline-flex h-10 items-center justify-center gap-2 self-start rounded-lg border border-black/[0.12] px-4 text-xs font-semibold text-[#111114] transition-colors hover:bg-black/[0.04] whitespace-nowrap shrink-0 dark:border-white/[0.12] dark:text-[#F5F5F7] dark:hover:bg-white/[0.06]"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            Convert Another
          </button>
        </div>

        {/* Output Action Area: Signed-In vs Guest */}
        <div className="mt-7 border-t border-black/[0.07] pt-6 dark:border-white/[0.07]">
          {result.savedToLibrary ? (
            /* SIGNED-IN COMPLETION */
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-3.5 min-w-0">
                {result.targetPlatform === 'youtube' ? (
                  <YouTubeLogo className="h-7 w-10 shrink-0" />
                ) : (
                  <SpotifyLogo className="h-9 w-9 shrink-0" />
                )}
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-[#111114] dark:text-[#F5F5F7]">
                    Playlist added to your {targetName} library
                  </p>
                  <p className="mt-0.5 truncate font-mono text-xs text-[#5A5A66] dark:text-[#8E8E9C]">
                    {result.targetPlaylistUrl}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                <button
                  type="button"
                  onClick={() => handleCopy('library-url', result.targetPlaylistUrl)}
                  className="inline-flex h-11 items-center gap-2 rounded-xl border border-black/[0.12] px-4 text-xs font-semibold text-[#111114] transition-colors hover:bg-black/[0.04] whitespace-nowrap shrink-0 dark:border-white/[0.12] dark:text-[#F5F5F7] dark:hover:bg-white/[0.06]"
                >
                  {copiedId === 'library-url' ? (
                    <>
                      <Check className="h-4 w-4 text-[#15803D] dark:text-[#1DB954]" aria-hidden="true" />
                      Copied Link
                    </>
                  ) : (
                    <>
                      <Copy className="h-4 w-4" aria-hidden="true" />
                      Copy Link
                    </>
                  )}
                </button>
                <a
                  href={result.targetPlaylistUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={`inline-flex h-11 items-center gap-2 rounded-xl px-5 text-sm font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    result.targetPlatform === 'youtube'
                      ? 'bg-[#E62117] text-white hover:bg-[#CC1B12]'
                      : 'bg-[#1DB954] text-[#0B0B0D] hover:bg-[#18A349]'
                  }`}
                >
                  Open in {targetName}
                  <ExternalLink className="h-4 w-4" aria-hidden="true" />
                </a>
              </div>
            </div>
          ) : result.targetPlatform === 'youtube' ? (
            /* GUEST MODE -> YOUTUBE INSTANT-PLAY LINKS (SINGLE OR MULTI-PART) */
            <div>
              <div className="flex flex-col gap-1 sm:flex-row sm:items-baseline sm:justify-between">
                <h3 className="font-display text-base font-semibold text-[#111114] dark:text-[#F5F5F7]">
                  {liveGuestParts.length > 1
                    ? `Instant-Play YouTube Links (${liveGuestParts.length} parts)`
                    : 'Instant-Play YouTube Link'}
                </h3>
                <p className="text-xs text-[#5A5A66] dark:text-[#8E8E9C]">
                  {liveGuestParts.length > 1
                    ? 'Split into 50-track chunks so every song plays continuously with zero signup.'
                    : 'Opens an anonymous YouTube queue immediately with no login required.'}
                </p>
              </div>

              <div className="mt-4 divide-y divide-black/[0.07] rounded-xl border border-black/[0.08] bg-[#F7F7F5] dark:divide-white/[0.07] dark:border-white/[0.08] dark:bg-[#19191F]">
                {liveGuestParts.map((part) => {
                  const copyKey = `part-${part.partNumber}`;
                  return (
                    <div
                      key={part.partNumber}
                      className="flex flex-col gap-3 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="flex items-center gap-3.5 min-w-0">
                        <YouTubeLogo className="h-5 w-7 shrink-0" />
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-x-2 text-sm font-semibold text-[#111114] dark:text-[#F5F5F7]">
                            <span>
                              {liveGuestParts.length > 1
                                ? `Part ${part.partNumber}`
                                : 'Full Instant Queue'}
                            </span>
                            <span
                              aria-hidden="true"
                              className="text-[#5A5A66] dark:text-[#7E7E8C]"
                            >
                              ·
                            </span>
                            <span className="font-mono text-xs font-normal tabular-nums text-[#5A5A66] dark:text-[#9A9AA8]">
                              Tracks {part.startIndex}–{part.endIndex} ({part.trackCount})
                            </span>
                            <span
                              aria-hidden="true"
                              className="text-[#5A5A66] dark:text-[#7E7E8C]"
                            >
                              ·
                            </span>
                            <span className="font-mono text-xs font-normal tabular-nums text-[#5A5A66] dark:text-[#9A9AA8]">
                              {part.durationLabel}
                            </span>
                          </div>
                          <p className="mt-0.5 max-w-md truncate font-mono text-[11px] text-[#5A5A66] dark:text-[#7E7E8C]">
                            {part.url}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleCopy(copyKey, part.url)}
                          className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-black/[0.1] bg-[#FFFFFF] px-3.5 text-xs font-semibold text-[#111114] transition-colors hover:bg-black/[0.04] whitespace-nowrap shrink-0 dark:border-white/[0.1] dark:bg-[#141418] dark:text-[#F5F5F7] dark:hover:bg-white/[0.06]"
                        >
                          {copiedId === copyKey ? (
                            <>
                              <Check className="h-3.5 w-3.5 text-[#15803D] dark:text-[#1DB954]" aria-hidden="true" />
                              Copied
                            </>
                          ) : (
                            <>
                              <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                              Copy Link
                            </>
                          )}
                        </button>
                        <a
                          href={part.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-[#E62117] px-4 text-xs font-semibold text-white transition-colors hover:bg-[#CC1B12] whitespace-nowrap shrink-0"
                        >
                          Play {liveGuestParts.length > 1 ? `Part ${part.partNumber}` : 'on YouTube'}
                          <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                        </a>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Soft optional account connect prompt */}
              <div className="mt-4 flex flex-col gap-3 rounded-xl border border-black/[0.07] px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between dark:border-white/[0.07]">
                <p className="text-xs leading-relaxed text-[#5A5A66] dark:text-[#9A9AA8]">
                  <span className="font-semibold text-[#111114] dark:text-[#F5F5F7]">
                    Want to keep this permanently?
                  </span>{' '}
                  {liveGuestParts.length > 1
                    ? `Connect YouTube to merge all ${liveGuestParts.length} parts into one saved playlist in your library.`
                    : 'Connect your Google / YouTube account to save it directly into your playlists.'}
                </p>
                <button
                  type="button"
                  onClick={onSaveGuestResultToLibrary}
                  className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-[#111114] px-4 text-xs font-semibold text-[#F5F5F7] transition-colors hover:bg-[#27272E] whitespace-nowrap shrink-0 dark:bg-[#F5F5F7] dark:text-[#0B0B0D] dark:hover:bg-[#E2E2E8]"
                >
                  Connect YouTube & Save
                </button>
              </div>
            </div>
          ) : (
            /* GUEST MODE -> SPOTIFY */
            <div>
              <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-start gap-3.5 min-w-0">
                  <SpotifyLogo className="mt-0.5 h-9 w-9 shrink-0" />
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-[#111114] dark:text-[#F5F5F7]">
                      All {matchedCount} Spotify tracks are matched and ready
                    </p>
                    <p className="mt-0.5 text-xs leading-relaxed text-[#5A5A66] dark:text-[#9A9AA8]">
                      Spotify requires an account to create a playable playlist—connect now to push these tracks straight into your library, or copy the matched tracklist.
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleCopy('tracklist', tracklistPlainText)}
                    className="inline-flex h-11 items-center gap-2 rounded-xl border border-black/[0.12] px-4 text-xs font-semibold text-[#111114] transition-colors hover:bg-black/[0.04] whitespace-nowrap shrink-0 dark:border-white/[0.12] dark:text-[#F5F5F7] dark:hover:bg-white/[0.06]"
                  >
                    {copiedId === 'tracklist' ? (
                      <>
                        <Check className="h-4 w-4 text-[#15803D] dark:text-[#1DB954]" aria-hidden="true" />
                        Copied Tracklist
                      </>
                    ) : (
                      <>
                        <ListMusic className="h-4 w-4" aria-hidden="true" />
                        Copy Tracklist
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={onSaveGuestResultToLibrary}
                    className="inline-flex h-11 items-center gap-2 rounded-xl bg-[#1DB954] px-5 text-sm font-semibold text-[#0B0B0D] transition-colors hover:bg-[#18A349] whitespace-nowrap shrink-0"
                  >
                    Connect Spotify & Save
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Track Review & Full Match Ledger */}
      <div className="mt-6 rounded-2xl border border-black/[0.09] bg-[#FFFFFF] p-6 sm:p-7 dark:border-white/[0.09] dark:bg-[#141418]">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="font-display text-lg font-semibold text-[#111114] dark:text-[#F5F5F7]">
              Track matching ledger
            </h3>
            <p className="mt-0.5 text-xs text-[#5A5A66] dark:text-[#8E8E9C]">
              {reviewCount > 0
                ? `${reviewCount} ${reviewCount === 1 ? 'track has' : 'tracks have'} an alternate version or duration difference you can swap.`
                : 'Every active track is verified and matched cleanly.'}
            </p>
          </div>

          {/* Interactive Segmented Filter Control */}
          <div
            role="tablist"
            aria-label="Filter tracks"
            className="inline-flex items-center gap-1 rounded-xl bg-[#EFEFED] p-1 self-start dark:bg-[#1E1E24]"
          >
            <button
              type="button"
              role="tab"
              aria-selected={filter === 'review'}
              onClick={() => setFilter('review')}
              className={`h-9 rounded-lg px-3.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                filter === 'review'
                  ? 'bg-[#FFFFFF] text-[#111114] shadow-xs dark:bg-[#0B0B0D] dark:text-[#F5F5F7]'
                  : 'text-[#5A5A66] hover:text-[#111114] dark:text-[#9A9AA8] dark:hover:text-[#F5F5F7]'
              }`}
            >
              Needs Review ({reviewCount})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={filter === 'matched'}
              onClick={() => setFilter('matched')}
              className={`h-9 rounded-lg px-3.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                filter === 'matched'
                  ? 'bg-[#FFFFFF] text-[#111114] shadow-xs dark:bg-[#0B0B0D] dark:text-[#F5F5F7]'
                  : 'text-[#5A5A66] hover:text-[#111114] dark:text-[#9A9AA8] dark:hover:text-[#F5F5F7]'
              }`}
            >
              Matched ({matchedCount})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={filter === 'all'}
              onClick={() => setFilter('all')}
              className={`h-9 rounded-lg px-3.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                filter === 'all'
                  ? 'bg-[#FFFFFF] text-[#111114] shadow-xs dark:bg-[#0B0B0D] dark:text-[#F5F5F7]'
                  : 'text-[#5A5A66] hover:text-[#111114] dark:text-[#9A9AA8] dark:hover:text-[#F5F5F7]'
              }`}
            >
              All ({result.tracks.length})
            </button>
          </div>
        </div>

        {/* Track Rows */}
        <div className="track-scroll mt-5 max-h-[420px] divide-y divide-black/[0.06] overflow-y-auto pr-1 dark:divide-white/[0.06]">
          {filteredTracks.length === 0 ? (
            <div className="py-10 text-center text-sm text-[#5A5A66] dark:text-[#8E8E9C]">
              No tracks need attention here.
            </div>
          ) : (
            filteredTracks.map((track) => (
              <TrackLedgerRow
                key={track.id}
                track={track}
                expanded={expandedTrackId === track.id}
                onToggleExpand={() =>
                  setExpandedTrackId((prev) => (prev === track.id ? null : track.id))
                }
                onResolve={(candidate) => {
                  onResolveTrack(track.id, candidate);
                  setExpandedTrackId(null);
                }}
                onToggleRemove={() => onToggleRemoveTrack(track.id)}
              />
            ))
          )}
        </div>
      </div>
    </motion.div>
  );
}

interface TrackLedgerRowProps {
  track: TrackItem;
  expanded: boolean;
  onToggleExpand: () => void;
  onResolve: (candidate: AlternativeCandidate) => void;
  onToggleRemove: () => void;
}

function TrackLedgerRow({
  track,
  expanded,
  onToggleExpand,
  onResolve,
  onToggleRemove,
}: TrackLedgerRowProps) {
  const needsAttention =
    !track.removed && (track.status === 'review' || track.status === 'unmatched') && !track.resolved;

  return (
    <div className={`py-3.5 transition-opacity ${track.removed ? 'opacity-45' : 'opacity-100'}`}>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3.5 min-w-0">
          <span className="mt-0.5 w-7 shrink-0 font-mono text-xs tabular-nums text-[#5A5A66] dark:text-[#7E7E8C]">
            {String(track.index).padStart(2, '0')}
          </span>
          <div className="min-w-0">
            <p
              className={`truncate text-sm font-medium text-[#111114] dark:text-[#F5F5F7] ${
                track.removed ? 'line-through' : ''
              }`}
            >
              {track.title}
            </p>
            <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-[#5A5A66] dark:text-[#8E8E9C]">
              <span className="truncate">{track.artist}</span>
              <span aria-hidden="true">·</span>
              <span className="truncate">{track.album}</span>
            </div>
            {needsAttention && track.reviewReason && (
              <p className="mt-1.5 text-xs text-[#B45309] dark:text-[#FBBF24]">
                {track.reviewReason}
              </p>
            )}
            {track.resolved && (
              <p className="mt-1 text-xs text-[#15803D] dark:text-[#1DB954]">
                Swapped to: {track.matchedTitle}
              </p>
            )}
          </div>
        </div>

        <div className="flex items-center justify-between gap-4 pl-10 sm:justify-end sm:pl-0 shrink-0">
          {/* Status with icon + text (never color alone) */}
          <div className="flex items-center gap-1.5 text-xs font-medium whitespace-nowrap">
            {track.removed ? (
              <span className="text-[#5A5A66] dark:text-[#8E8E9C]">Excluded</span>
            ) : track.resolved ? (
              <>
                <CheckCircle2 className="h-3.5 w-3.5 text-[#15803D] dark:text-[#1DB954]" aria-hidden="true" />
                <span className="text-[#15803D] dark:text-[#1DB954]">Resolved</span>
              </>
            ) : track.status === 'matched' ? (
              <>
                <Check className="h-3.5 w-3.5 text-[#15803D] dark:text-[#1DB954]" aria-hidden="true" />
                <span className="text-[#5A5A66] dark:text-[#9A9AA8]">Matched</span>
              </>
            ) : track.status === 'review' ? (
              <>
                <AlertTriangle className="h-3.5 w-3.5 text-[#B45309] dark:text-[#F59E0B]" aria-hidden="true" />
                <span className="text-[#B45309] dark:text-[#F59E0B]">Check version</span>
              </>
            ) : (
              <>
                <XCircle className="h-3.5 w-3.5 text-[#C81D15] dark:text-[#FF5A52]" aria-hidden="true" />
                <span className="text-[#C81D15] dark:text-[#FF5A52]">Not found</span>
              </>
            )}
          </div>

          <span className="font-mono text-xs tabular-nums text-[#5A5A66] dark:text-[#7E7E8C]">
            {track.duration}
          </span>

          {track.alternatives && track.alternatives.length > 0 && !track.removed && (
            <button
              type="button"
              onClick={onToggleExpand}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-black/[0.1] px-3 text-xs font-semibold text-[#111114] transition-colors hover:bg-black/[0.04] whitespace-nowrap shrink-0 dark:border-white/[0.12] dark:text-[#F5F5F7] dark:hover:bg-white/[0.06]"
            >
              <RefreshCw className="h-3 w-3" aria-hidden="true" />
              {expanded ? 'Close' : 'Swap Match'}
            </button>
          )}

          {(needsAttention || track.removed) && (
            <button
              type="button"
              onClick={onToggleRemove}
              aria-label={track.removed ? `Restore ${track.title}` : `Remove ${track.title}`}
              className="inline-flex h-8 items-center gap-1 rounded-lg px-2.5 text-xs font-medium text-[#5A5A66] transition-colors hover:bg-black/[0.05] hover:text-[#111114] whitespace-nowrap shrink-0 dark:text-[#8E8E9C] dark:hover:bg-white/[0.06] dark:hover:text-[#F5F5F7]"
            >
              {track.removed ? (
                'Restore'
              ) : (
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              )}
            </button>
          )}
        </div>
      </div>

      {/* Expandable Candidate Picker */}
      {expanded && track.alternatives && !track.removed && (
        <div className="mt-3 ml-10 space-y-2 rounded-xl border border-black/[0.08] bg-[#F7F7F5] p-3.5 dark:border-white/[0.08] dark:bg-[#1B1B22]">
          <p className="text-xs font-semibold text-[#111114] dark:text-[#F5F5F7]">
            Choose the best match
          </p>
          {track.alternatives.map((alt) => (
            <div
              key={alt.id}
              className="flex flex-col gap-2 rounded-lg border border-black/[0.06] bg-[#FFFFFF] px-3.5 py-2.5 sm:flex-row sm:items-center sm:justify-between dark:border-white/[0.06] dark:bg-[#141418]"
            >
              <div className="min-w-0">
                <p className="truncate text-xs font-semibold text-[#111114] dark:text-[#F5F5F7]">
                  {alt.title}
                </p>
                <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[11px] text-[#5A5A66] dark:text-[#8E8E9C]">
                  <span>{alt.channelOrArtist}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">{alt.duration}</span>
                  <span aria-hidden="true">·</span>
                  <span>{alt.note}</span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onResolve(alt)}
                className="h-8 rounded-lg bg-[#111114] px-3 text-xs font-semibold text-[#F5F5F7] transition-colors hover:bg-[#27272E] whitespace-nowrap shrink-0 dark:bg-[#F5F5F7] dark:text-[#0B0B0D] dark:hover:bg-[#E2E2E8]"
              >
                Use Match
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
