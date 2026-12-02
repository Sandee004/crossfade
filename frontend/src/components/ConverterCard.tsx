import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertCircle,
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  Disc3,
  ExternalLink,
  Link2,
  Loader2,
  RefreshCw,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import {
  directionFromPlatform,
  exportConversionJob,
  getConversionJob,
  platformFromDirection,
  previewPlaylist,
  resumeConversionJob,
  startConversion,
  subscribeConversionStream,
  swapTrackMatch,
} from '../api';
import type {
  AuthStatusResponse,
  ExportLink,
  JobTrackOut,
  Platform,
  PreviewResponse,
} from '../types';
import { SpotifyLogo, YouTubeLogo } from './PlatformLogos';

type Stage = 'input' | 'converting' | 'done';

const ACTIVE_JOB_STORAGE_KEY = 'crossfade_active_job_id';

interface ConverterCardProps {
  authStatus: AuthStatusResponse | null;
  onConnectAccount: (notice?: string) => void;
}

function detectPlatformFromInput(raw: string): Platform | null {
  const lower = raw.trim().toLowerCase();
  if (lower.includes('open.spotify.com') || lower.startsWith('spotify:playlist:')) {
    return 'spotify';
  }
  if (lower.includes('youtube.com') || lower.includes('youtu.be')) {
    return 'youtube';
  }
  return null;
}

export const ConverterCard: React.FC<ConverterCardProps> = ({
  authStatus,
  onConnectAccount,
}) => {
  const [sourcePlatform, setSourcePlatform] = useState<Platform>('spotify');
  const [urlInput, setUrlInput] = useState<string>('');
  const [stage, setStage] = useState<Stage>('input');

  const [preview, setPreview] = useState<PreviewResponse | null>(null);
  const [previewLoading, setPreviewLoading] = useState<boolean>(false);
  const [previewError, setPreviewError] = useState<string | null>(null);

  const [jobId, setJobId] = useState<string | null>(null);
  const [playlistName, setPlaylistName] = useState<string>('Converted Playlist');
  const [tracks, setTracks] = useState<JobTrackOut[]>([]);
  const [totalTracks, setTotalTracks] = useState<number>(0);
  const [matchedCount, setMatchedCount] = useState<number>(0);
  const [elapsedSeconds, setElapsedSeconds] = useState<number>(0);
  const [currentTrack, setCurrentTrack] = useState<{ title: string; artist: string } | null>(null);

  const [startingConversion, setStartingConversion] = useState<boolean>(false);
  const [jobError, setJobError] = useState<string | null>(null);

  const [exportLinks, setExportLinks] = useState<ExportLink[]>([]);
  const [connectedPlaylistUrl, setConnectedPlaylistUrl] = useState<string | null>(null);
  const [exporting, setExporting] = useState<boolean>(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const [copiedPart, setCopiedPart] = useState<number | null>(null);

  const [reviewOpenIndex, setReviewOpenIndex] = useState<number | null>(null);
  const [swappingIndex, setSwappingIndex] = useState<number | null>(null);

  const timerRef = useRef<number | null>(null);
  const streamCloseRef = useRef<(() => void) | null>(null);

  const targetPlatform: Platform = sourcePlatform === 'spotify' ? 'youtube' : 'spotify';
  const isTargetConnected =
    targetPlatform === 'youtube'
      ? Boolean(authStatus?.google.connected)
      : Boolean(authStatus?.spotify.connected);

  const hasValidInput = detectPlatformFromInput(urlInput) !== null;

  const stopTimer = useCallback(() => {
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const closeStream = useCallback(() => {
    if (streamCloseRef.current) {
      streamCloseRef.current();
      streamCloseRef.current = null;
    }
  }, []);

  const startElapsedTimer = useCallback(() => {
    stopTimer();
    timerRef.current = window.setInterval(() => {
      setElapsedSeconds((prev) => prev + 1);
    }, 1000);
  }, [stopTimer]);

  useEffect(() => {
    return () => {
      stopTimer();
      closeStream();
    };
  }, [stopTimer, closeStream]);

  const attachStream = useCallback(
    (activeJobId: string) => {
      closeStream();
      setJobError(null);

      streamCloseRef.current = subscribeConversionStream(activeJobId, {
        onEvent: async (evt) => {
          if (evt.event === 'track') {
            setMatchedCount(evt.processed);
            setTotalTracks(evt.total);
            if (evt.title && evt.artist) {
              setCurrentTrack({ title: evt.title, artist: evt.artist });
            }

            if (typeof evt.track_index === 'number') {
              const incoming: JobTrackOut = {
                id: evt.track_id ?? evt.track_index,
                track_index: evt.track_index,
                title: evt.title ?? 'Unknown Track',
                artist: evt.artist ?? 'Unknown Artist',
                duration: evt.duration ?? '',
                matched_id: evt.matched_id ?? null,
                confidence: evt.confidence ?? 0,
                status: (evt.status as JobTrackOut['status']) ?? 'matched',
                needs_review: Boolean(evt.needs_review),
                candidates: evt.candidates ?? [],
              };

              setTracks((prev) => {
                const idx = prev.findIndex((t) => t.track_index === incoming.track_index);
                if (idx === -1) {
                  return [...prev, incoming].sort((a, b) => a.track_index - b.track_index);
                }
                const next = [...prev];
                next[idx] = incoming;
                return next;
              });
            }
          } else if (evt.event === 'complete') {
            stopTimer();
            closeStream();
            try {
              const detail = await getConversionJob(activeJobId);
              setTracks(detail.tracks);
              setTotalTracks(detail.total_tracks);
              setMatchedCount(detail.processed_tracks);
              setPlaylistName(detail.playlist_name || 'Converted Playlist');
              setExportLinks(detail.result_links);
              setSourcePlatform(platformFromDirection(detail.direction));
            } catch {
              if (evt.result_links) {
                setExportLinks(evt.result_links);
              }
            }
            setStage('done');
          } else if (evt.event === 'error') {
            stopTimer();
            closeStream();
            setJobError(evt.error || 'Conversion interrupted. You can resume from the last checkpoint.');
          }
        },
        onConnectionError: async () => {
          // Verify whether job actually finished before surfacing connection error
          try {
            const detail = await getConversionJob(activeJobId);
            if (detail.status === 'completed') {
              stopTimer();
              setTracks(detail.tracks);
              setTotalTracks(detail.total_tracks);
              setMatchedCount(detail.processed_tracks);
              setExportLinks(detail.result_links);
              setStage('done');
              return;
            }
            if (detail.status === 'failed') {
              stopTimer();
              setJobError(detail.error_message || 'Conversion failed.');
              return;
            }
          } catch {
            // fall through to generic stream error
          }
          stopTimer();
          setJobError('Live stream disconnected. Click Resume to continue from your last saved track.');
        },
      });
    },
    [closeStream, stopTimer]
  );

  // Restore active/completed job across OAuth redirects or page refresh
  useEffect(() => {
    const savedJobId = window.sessionStorage.getItem(ACTIVE_JOB_STORAGE_KEY);
    if (!savedJobId) return;

    let cancelled = false;
    (async () => {
      try {
        const detail = await getConversionJob(savedJobId);
        if (cancelled) return;
        setJobId(detail.job_id);
        setSourcePlatform(platformFromDirection(detail.direction));
        setPlaylistName(detail.playlist_name || 'Converted Playlist');
        setTracks(detail.tracks);
        setTotalTracks(detail.total_tracks);
        setMatchedCount(detail.processed_tracks);
        setExportLinks(detail.result_links);

        if (detail.status === 'completed') {
          setStage('done');
        } else if (detail.status === 'running' || detail.status === 'pending') {
          setStage('converting');
          startElapsedTimer();
          attachStream(detail.job_id);
        } else if (detail.status === 'failed') {
          setStage('converting');
          setJobError(detail.error_message || 'Previous run stopped early.');
        }
      } catch {
        window.sessionStorage.removeItem(ACTIVE_JOB_STORAGE_KEY);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [attachStream, startElapsedTimer]);

  // Debounced live playlist preview when pasting a URL
  useEffect(() => {
    if (stage !== 'input') return;
    const trimmed = urlInput.trim();
    const detected = detectPlatformFromInput(trimmed);
    if (!trimmed || !detected) {
      setPreview(null);
      setPreviewError(null);
      setPreviewLoading(false);
      return;
    }

    if (detected !== sourcePlatform) {
      setSourcePlatform(detected);
    }

    let cancelled = false;
    const timer = window.setTimeout(async () => {
      setPreviewLoading(true);
      setPreviewError(null);
      try {
        const data = await previewPlaylist(trimmed, directionFromPlatform(detected));
        if (!cancelled) {
          setPreview(data);
        }
      } catch (err) {
        if (!cancelled) {
          setPreview(null);
          setPreviewError(err instanceof Error ? err.message : 'Unable to load playlist preview.');
        }
      } finally {
        if (!cancelled) {
          setPreviewLoading(false);
        }
      }
    }, 400);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [urlInput, stage, sourcePlatform]);

  const handlePlatformChange = (next: Platform) => {
    if (stage !== 'input') return;
    setSourcePlatform(next);
    setUrlInput('');
    setPreview(null);
    setPreviewError(null);
  };

  const handleStartConversion = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = urlInput.trim();
    const detected = detectPlatformFromInput(trimmed);
    if (!detected || startingConversion) return;

    setStartingConversion(true);
    setPreviewError(null);
    setJobError(null);
    setExportError(null);
    setConnectedPlaylistUrl(null);
    setExportLinks([]);
    setReviewOpenIndex(null);

    try {
      const created = await startConversion(
        trimmed,
        directionFromPlatform(detected),
        preview?.title
      );
      window.sessionStorage.setItem(ACTIVE_JOB_STORAGE_KEY, created.job_id);
      setJobId(created.job_id);
      setSourcePlatform(platformFromDirection(created.direction));
      setPlaylistName(created.playlist_name || preview?.title || 'Converted Playlist');
      setTracks([]);
      setTotalTracks(created.total_tracks);
      setMatchedCount(0);
      setElapsedSeconds(0);
      setCurrentTrack({ title: 'Matching tracks...', artist: 'Starting conversion engine' });
      setStage('converting');
      startElapsedTimer();
      attachStream(created.job_id);
    } catch (err) {
      setPreviewError(err instanceof Error ? err.message : 'Failed to start conversion.');
    } finally {
      setStartingConversion(false);
    }
  };

  const handleResumeJob = async () => {
    if (!jobId) return;
    setJobError(null);
    try {
      await resumeConversionJob(jobId);
      startElapsedTimer();
      attachStream(jobId);
    } catch (err) {
      setJobError(err instanceof Error ? err.message : 'Unable to resume job.');
    }
  };

  const handleReset = () => {
    stopTimer();
    closeStream();
    window.sessionStorage.removeItem(ACTIVE_JOB_STORAGE_KEY);
    setStage('input');
    setJobId(null);
    setTracks([]);
    setTotalTracks(0);
    setMatchedCount(0);
    setElapsedSeconds(0);
    setCurrentTrack(null);
    setJobError(null);
    setExportLinks([]);
    setConnectedPlaylistUrl(null);
    setExportError(null);
    setReviewOpenIndex(null);
  };

  const handleSelectCandidate = async (trackIndex: number, candidateId: string) => {
    if (!jobId) return;
    setSwappingIndex(trackIndex);
    try {
      const updated = await swapTrackMatch(jobId, trackIndex, candidateId);
      setTracks((prev) =>
        prev.map((track) =>
          track.track_index === trackIndex
            ? {
                ...track,
                matched_id: updated.matched_id,
                confidence: updated.confidence,
                status: updated.status,
                needs_review: false,
              }
            : track
        )
      );
      if (updated.result_links.length > 0) {
        setExportLinks(updated.result_links);
      }
      setReviewOpenIndex(null);
    } catch (err) {
      setExportError(err instanceof Error ? err.message : 'Failed to swap track match.');
    } finally {
      setSwappingIndex(null);
    }
  };

  const handleExportToLibrary = async () => {
    if (!jobId || exporting) return;
    setExporting(true);
    setExportError(null);
    try {
      const res = await exportConversionJob(jobId, 'connected', playlistName, false);
      if (res.playlist_url) {
        setConnectedPlaylistUrl(res.playlist_url);
      }
      if (res.links.length > 0) {
        setExportLinks(res.links);
      }
    } catch (err) {
      setExportError(err instanceof Error ? err.message : 'Failed to save playlist to your account.');
    } finally {
      setExporting(false);
    }
  };

  const handleCopyLink = (part: number, url: string) => {
    navigator.clipboard?.writeText(url);
    setCopiedPart(part);
    window.setTimeout(() => setCopiedPart(null), 2000);
  };

  const progressRatio = totalTracks > 0 ? Math.min(1, matchedCount / totalTracks) : 0;
  const ringRadius = 118;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const strokeDashoffset = ringCircumference * (1 - progressRatio);

  const formattedTime = useMemo(() => {
    const mins = Math.floor(elapsedSeconds / 60)
      .toString()
      .padStart(2, '0');
    const secs = (elapsedSeconds % 60).toString().padStart(2, '0');
    return `${mins}:${secs}`;
  }, [elapsedSeconds]);

  const flaggedTracks = useMemo(() => tracks.filter((t) => t.needs_review), [tracks]);
  const failedTracksCount = useMemo(() => tracks.filter((t) => t.status === 'failed').length, [tracks]);
  const matchedTracksCount = useMemo(
    () => tracks.filter((t) => t.status === 'matched').length,
    [tracks]
  );

  const accentStroke = sourcePlatform === 'spotify' ? '#1ED760' : '#FF3B30';

  return (
    <div className="relative w-full max-w-2xl mx-auto">
      {/* Ambient accent aura */}
      <div
        className={`pointer-events-none absolute -inset-4 rounded-[2.5rem] blur-3xl opacity-[0.08] dark:opacity-20 transition-colors duration-500 ${
          sourcePlatform === 'spotify' ? 'bg-spotify' : 'bg-youtube'
        }`}
      />

      <div className="relative rounded-3xl border border-black/[0.08] dark:border-zinc-800 bg-white dark:bg-graphite/95 backdrop-blur-xl shadow-[0_12px_40px_-12px_rgba(17,17,20,0.08)] dark:shadow-2xl overflow-hidden transition-all duration-300">
        {/* Top Hardware Strip */}
        <div className="px-6 py-4 border-b border-black/[0.06] dark:border-zinc-800/80 bg-[#FAF9F7] dark:bg-transparent flex items-center justify-between text-xs font-mono text-zinc-500 dark:text-zinc-400">
          <div className="flex items-center gap-2">
            <span
              className={`w-2 h-2 rounded-full ${
                stage === 'converting'
                  ? 'bg-brass animate-pulse'
                  : sourcePlatform === 'spotify'
                  ? 'bg-spotify'
                  : 'bg-youtube'
              }`}
            />
            <span>
              {stage === 'input' && `SOURCE: ${sourcePlatform.toUpperCase()} → ${targetPlatform.toUpperCase()}`}
              {stage === 'converting' && 'LIVE MATCH ENGINE // STREAMING'}
              {stage === 'done' && `COMPLETE // ${totalTracks} TRACKS PROCESSED`}
            </span>
          </div>
          <span>{isTargetConnected ? 'SYNC: LIBRARY' : 'MODE: GUEST LINK'}</span>
        </div>

        {/* Main Morphing Stage */}
        <div className="p-6 sm:p-10 min-h-[440px] flex flex-col justify-center">
          {/* STATE A: INPUT */}
          {stage === 'input' && (
            <div className="flex flex-col items-center text-center animate-fadeIn">
              {/* Platform Slider Toggle */}
              <div
                role="radiogroup"
                aria-label="Choose source platform"
                className="relative grid w-full max-w-[332px] grid-cols-2 rounded-2xl border border-black/[0.08] bg-[#F1F1EE] p-1.5 dark:border-white/[0.08] dark:bg-[#0C0C0F] mb-8"
              >
                {(['spotify', 'youtube'] as const).map((platform) => {
                  const active = sourcePlatform === platform;
                  return (
                    <button
                      key={platform}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      onClick={() => handlePlatformChange(platform)}
                      className={`relative z-10 flex h-11 items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold transition-colors duration-150 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1DB954] ${
                        active
                          ? 'text-[#111114] dark:text-[#F5F5F7]'
                          : 'text-[#5A5A66] hover:text-[#111114] dark:text-[#8E8E9C] dark:hover:text-[#D8D8E2]'
                      }`}
                    >
                      {active && (
                        <motion.span
                          layoutId="platform-slider-thumb"
                          transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                          className="absolute inset-0 -z-10 rounded-xl border border-black/[0.08] bg-[#FFFFFF] shadow-xs dark:border-white/[0.1] dark:bg-[#1E1E24]"
                        />
                      )}
                      {platform === 'spotify' ? (
                        <SpotifyLogo className="h-4 w-4 shrink-0" />
                      ) : (
                        <YouTubeLogo className="h-3.5 w-5 shrink-0" />
                      )}
                      <span>{platform === 'spotify' ? 'Spotify' : 'YouTube'}</span>
                    </button>
                  );
                })}
              </div>

              {/* Active Platform Logo Above Search Bar */}
              <div className="mt-1 mb-6 flex flex-col items-center gap-2.5">
                <div className="relative h-16 w-full flex items-center justify-center">
                  <AnimatePresence initial={false}>
                    {sourcePlatform === 'spotify' ? (
                      <motion.div
                        key="logo-spotify"
                        initial={{ opacity: 0, x: -18, scale: 0.9 }}
                        animate={{ opacity: 1, x: 0, scale: 1 }}
                        exit={{ opacity: 0, x: -18, scale: 0.9 }}
                        transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                        className="absolute inset-0 flex items-center justify-center"
                      >
                        <SpotifyLogo className="h-14 w-14 sm:h-16 sm:w-16" />
                      </motion.div>
                    ) : (
                      <motion.div
                        key="logo-youtube"
                        initial={{ opacity: 0, x: 18, scale: 0.9 }}
                        animate={{ opacity: 1, x: 0, scale: 1 }}
                        exit={{ opacity: 0, x: 18, scale: 0.9 }}
                        transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                        className="absolute inset-0 flex items-center justify-center"
                      >
                        <YouTubeLogo className="h-11 w-16 sm:h-12 sm:w-[70px]" />
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
                <span className="font-display text-sm font-semibold tracking-tight text-[#111114] dark:text-[#F5F5F7]">
                  {sourcePlatform === 'spotify' ? 'Paste a Spotify playlist' : 'Paste a YouTube playlist'}
                </span>
              </div>

              {/* Search / Link Input Form */}
              <form onSubmit={handleStartConversion} className="w-full max-w-lg space-y-4">
                <div className="relative flex items-center">
                  <Link2 className="w-4 h-4 text-zinc-400 absolute left-4 pointer-events-none" />
                  <input
                    type="url"
                    value={urlInput}
                    onChange={(e) => setUrlInput(e.target.value)}
                    placeholder={
                      sourcePlatform === 'spotify'
                        ? 'https://open.spotify.com/playlist/...'
                        : 'https://www.youtube.com/playlist?list=...'
                    }
                    className="w-full pl-11 pr-32 py-4 rounded-2xl bg-zinc-50 dark:bg-obsidian border border-zinc-300 dark:border-zinc-700/80 text-sm text-zinc-900 dark:text-white placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-brass/60 transition-all"
                  />
                  <button
                    type="submit"
                    disabled={!hasValidInput || startingConversion}
                    className={`absolute right-2 px-4 py-2.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-all ${
                      hasValidInput && !startingConversion
                        ? 'bg-zinc-900 dark:bg-[#F4F2EC] text-white dark:text-obsidian hover:opacity-90 cursor-pointer'
                        : 'bg-zinc-200 dark:bg-zinc-800 text-zinc-400 dark:text-zinc-600 cursor-not-allowed'
                    }`}
                  >
                    {startingConversion ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        <span>Starting</span>
                      </>
                    ) : (
                      <>
                        <span>Convert</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </>
                    )}
                  </button>
                </div>

                {/* Live Playlist Preview Card */}
                {previewLoading && (
                  <div className="flex items-center gap-3 p-3.5 rounded-2xl bg-zinc-100/90 dark:bg-obsidian/80 border border-zinc-200 dark:border-zinc-800 text-left">
                    <Loader2 className="w-4 h-4 animate-spin text-brass shrink-0" />
                    <span className="text-xs font-mono text-zinc-500 dark:text-zinc-400">
                      Reading playlist metadata...
                    </span>
                  </div>
                )}

                {!previewLoading && preview && (
                  <div className="flex items-center justify-between p-3 rounded-2xl bg-zinc-100/90 dark:bg-obsidian/80 border border-zinc-200 dark:border-zinc-800 text-left">
                    <div className="flex items-center gap-3 min-w-0">
                      {preview.cover_url ? (
                        <img
                          src={preview.cover_url}
                          alt={preview.title}
                          className="w-11 h-11 rounded-xl object-cover shrink-0"
                        />
                      ) : (
                        <div className="w-11 h-11 rounded-xl bg-zinc-200 dark:bg-zinc-800 flex items-center justify-center shrink-0">
                          <Disc3 className="w-5 h-5 text-zinc-500" />
                        </div>
                      )}
                      <div className="min-w-0">
                        <p className="text-sm font-semibold truncate">{preview.title}</p>
                        <p className="text-xs text-zinc-500 dark:text-zinc-400 font-mono">
                          {preview.track_count} tracks
                          {preview.curator ? ` · ${preview.curator}` : ' · Ready to match'}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setUrlInput('');
                        setPreview(null);
                        setPreviewError(null);
                      }}
                      className="p-1.5 text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200"
                      aria-label="Clear link"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                )}

                {previewError && (
                  <div className="flex items-start gap-2.5 p-3 rounded-2xl border border-red-500/30 bg-red-500/10 text-left text-xs text-red-700 dark:text-red-300">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{previewError}</span>
                  </div>
                )}

                {!urlInput.trim() && (
                  <p className="text-xs text-zinc-500 dark:text-zinc-400 pt-1">
                    {sourcePlatform === 'spotify'
                      ? 'Public Spotify playlists convert immediately in Guest Mode — zero signup needed.'
                      : 'Paste any public YouTube playlist (?list=...) to match tracks onto Spotify.'}
                  </p>
                )}
              </form>
            </div>
          )}

          {/* STATE B: MORPHED CIRCULAR PROGRESS RING */}
          {stage === 'converting' && (
            <div className="flex flex-col items-center justify-center text-center">
              <div className="relative w-[276px] h-[276px] flex items-center justify-center">
                <svg className="w-full h-full -rotate-90" viewBox="0 0 264 264">
                  {/* Track Background Ring */}
                  <circle
                    cx="132"
                    cy="132"
                    r={ringRadius}
                    fill="none"
                    stroke="currentColor"
                    className="text-zinc-200 dark:text-zinc-800"
                    strokeWidth="7"
                  />
                  {/* Active Progress Ring */}
                  <circle
                    cx="132"
                    cy="132"
                    r={ringRadius}
                    fill="none"
                    stroke={accentStroke}
                    strokeWidth="7"
                    strokeLinecap="round"
                    strokeDasharray={ringCircumference}
                    strokeDashoffset={strokeDashoffset}
                    className="transition-all duration-500 ease-out"
                  />
                </svg>

                {/* Center Telemetry Inside the Ring */}
                <div className="absolute inset-6 flex flex-col items-center justify-center px-4">
                  <span className="font-mono text-[11px] uppercase tracking-widest text-zinc-400 mb-1">
                    {formattedTime}
                  </span>
                  <div className="font-mono text-4xl font-bold tracking-tight tabular-nums">
                    {matchedCount}
                    <span className="text-zinc-400 dark:text-zinc-600 text-2xl font-normal">
                      /{totalTracks}
                    </span>
                  </div>
                  <div className="mt-3 w-full">
                    <p className="text-sm font-semibold truncate text-zinc-900 dark:text-[#F4F2EC]">
                      {currentTrack?.title ?? 'Initializing...'}
                    </p>
                    <p className="text-xs text-zinc-500 dark:text-zinc-400 truncate mt-0.5">
                      {currentTrack?.artist ?? 'Reading metadata'}
                    </p>
                  </div>
                </div>
              </div>

              {jobError && (
                <div className="w-full max-w-md mt-5 p-3.5 rounded-2xl border border-red-500/30 bg-red-500/10 text-left text-xs text-red-700 dark:text-red-300 space-y-2">
                  <div className="flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{jobError}</span>
                  </div>
                  <button
                    type="button"
                    onClick={handleResumeJob}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-zinc-900 dark:bg-[#F4F2EC] text-white dark:text-obsidian font-semibold"
                  >
                    <RefreshCw className="w-3 h-3" />
                    Resume Conversion
                  </button>
                </div>
              )}

              {/* Live Match Ticker */}
              <div className="w-full max-w-md mt-7 space-y-2 text-left">
                {tracks.slice(-3).map((track) => (
                  <div
                    key={track.track_index}
                    className="flex items-center justify-between px-3.5 py-2 rounded-xl bg-zinc-100/80 dark:bg-obsidian/80 border border-zinc-200/70 dark:border-zinc-800/80 text-xs"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      {track.status === 'failed' ? (
                        <X className="w-3.5 h-3.5 text-red-500 shrink-0" />
                      ) : track.needs_review ? (
                        <AlertCircle className="w-3.5 h-3.5 text-brass shrink-0" />
                      ) : (
                        <Check className="w-3.5 h-3.5 text-spotify shrink-0" />
                      )}
                      <span className="truncate font-medium">
                        {track.artist} — {track.title}
                      </span>
                    </div>
                    <span className="font-mono text-[11px] text-zinc-400 shrink-0 ml-2">
                      {track.status === 'failed' ? 'No match' : `${Math.round((track.confidence ?? 0) * 100)}%`}
                    </span>
                  </div>
                ))}
              </div>

              <button
                type="button"
                onClick={handleReset}
                className="mt-5 text-xs text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200 transition-colors"
              >
                Cancel conversion
              </button>
            </div>
          )}

          {/* STATE C: COMPLETION */}
          {stage === 'done' && (
            <div className="space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-zinc-200 dark:border-zinc-800">
                <div className="flex items-center gap-3.5">
                  <div
                    className={`w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 ${
                      matchedTracksCount === 0 && flaggedTracks.length === 0
                        ? 'bg-red-500/15 text-red-500'
                        : 'bg-spotify/15 text-spotify'
                    }`}
                  >
                    {matchedTracksCount === 0 && flaggedTracks.length === 0 ? (
                      <AlertCircle className="w-6 h-6" />
                    ) : (
                      <CheckCircle2 className="w-6 h-6" />
                    )}
                  </div>
                  <div>
                    <h3 className="font-display font-bold text-xl">{playlistName}</h3>
                    <p className="text-xs font-mono text-zinc-500 dark:text-zinc-400">
                      {matchedTracksCount} auto-matched · {flaggedTracks.length} need review
                      {failedTracksCount > 0 ? ` · ${failedTracksCount} unmatched` : ''}
                      {elapsedSeconds > 0 ? ` · ${formattedTime}` : ''}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleReset}
                  className="inline-flex items-center gap-1.5 text-xs font-medium px-3.5 py-2 rounded-xl border border-zinc-300 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors self-start sm:self-auto"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Convert another
                </button>
              </div>

              {exportError && (
                <div className="flex items-start gap-2.5 p-3 rounded-2xl border border-red-500/30 bg-red-500/10 text-xs text-red-700 dark:text-red-300">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{exportError}</span>
                </div>
              )}

              {/* Action Area: Connected Library vs Guest Links */}
              {isTargetConnected && (
                <div className="p-5 rounded-2xl bg-zinc-100/80 dark:bg-obsidian border border-zinc-200 dark:border-zinc-800 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                  <div>
                    <p className="text-sm font-semibold">
                      {connectedPlaylistUrl
                        ? `Saved directly to your ${targetPlatform === 'youtube' ? 'YouTube' : 'Spotify'} library`
                        : `Ready to save to your ${targetPlatform === 'youtube' ? 'YouTube' : 'Spotify'} library`}
                    </p>
                    <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                      {connectedPlaylistUrl
                        ? 'Created as a private/unlisted playlist under your connected account.'
                        : 'Review any flagged tracks below, then export to your connected account.'}
                    </p>
                  </div>

                  {connectedPlaylistUrl ? (
                    <a
                      href={connectedPlaylistUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-zinc-900 dark:bg-[#F4F2EC] text-white dark:text-obsidian text-xs font-semibold hover:opacity-90 transition-opacity shrink-0"
                    >
                      Open in {targetPlatform === 'youtube' ? 'YouTube' : 'Spotify'}
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  ) : (
                    <button
                      type="button"
                      onClick={handleExportToLibrary}
                      disabled={exporting}
                      className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-zinc-900 dark:bg-[#F4F2EC] text-white dark:text-obsidian text-xs font-semibold hover:opacity-90 transition-opacity shrink-0 disabled:opacity-60 cursor-pointer"
                    >
                      {exporting ? (
                        <>
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          Saving...
                        </>
                      ) : (
                        <>
                          Save to {targetPlatform === 'youtube' ? 'YouTube' : 'Spotify'}
                          <ArrowRight className="w-3.5 h-3.5" />
                        </>
                      )}
                    </button>
                  )}
                </div>
              )}

              {/* Guest Links for Spotify -> YouTube (auto-chunked at 50 tracks per link) */}
              {!connectedPlaylistUrl && sourcePlatform === 'spotify' && (
                <div className="space-y-3">
                  <div className="p-5 rounded-2xl bg-zinc-100/80 dark:bg-obsidian border border-zinc-200 dark:border-zinc-800 space-y-3">
                    <div>
                      <span className="inline-block text-[10px] font-mono uppercase tracking-widest px-2 py-0.5 rounded bg-brass/15 text-amber-700 dark:text-brass mb-1.5">
                        Guest Instant-Play {exportLinks.length > 1 ? `(${exportLinks.length} Parts)` : 'Link'}
                      </span>
                      <p className="text-sm font-semibold">{playlistName}</p>
                    </div>

                    <div className="space-y-2">
                      {exportLinks.map((link) => (
                        <div
                          key={link.part}
                          className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 p-3 rounded-xl bg-white dark:bg-graphite border border-zinc-200/80 dark:border-zinc-800"
                        >
                          <span className="text-xs font-mono text-zinc-600 dark:text-zinc-300">
                            {exportLinks.length > 1 ? `Part ${link.part} · ` : ''}
                            {link.track_count} {link.track_count === 1 ? 'track' : 'tracks'}
                          </span>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => handleCopyLink(link.part, link.url)}
                              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-zinc-300 dark:border-zinc-700 text-xs font-medium hover:bg-zinc-200/60 dark:hover:bg-zinc-800 transition-colors"
                            >
                              {copiedPart === link.part ? (
                                <Check className="w-3.5 h-3.5 text-spotify" />
                              ) : (
                                <Copy className="w-3.5 h-3.5" />
                              )}
                              {copiedPart === link.part ? 'Copied' : 'Copy'}
                            </button>
                            <a
                              href={link.url}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-zinc-900 dark:bg-[#F4F2EC] text-white dark:text-obsidian text-xs font-semibold hover:opacity-90 transition-opacity"
                            >
                              Launch Playlist
                              <ExternalLink className="w-3.5 h-3.5" />
                            </a>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  {!isTargetConnected && (
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-3 rounded-2xl border border-dashed border-zinc-300 dark:border-zinc-700 text-xs">
                      <span className="text-zinc-600 dark:text-zinc-400">
                        Want this saved permanently to your YouTube library?
                      </span>
                      <button
                        type="button"
                        onClick={() => onConnectAccount()}
                        className="font-semibold text-zinc-900 dark:text-brass hover:underline shrink-0 text-left sm:text-right cursor-pointer"
                      >
                        Connect Google →
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* Spotify Connect prompt when YouTube -> Spotify in Guest mode */}
              {!isTargetConnected && sourcePlatform === 'youtube' && (
                <div className="p-5 rounded-2xl bg-zinc-100/80 dark:bg-obsidian border border-zinc-200 dark:border-zinc-800 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                  <div>
                    <p className="text-sm font-semibold">Connect Spotify to save this playlist</p>
                    <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                      Spotify has no guest queue link—connect your account to write all matched tracks straight to your
                      library.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onConnectAccount()}
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-spotify text-obsidian text-xs font-semibold hover:opacity-90 shrink-0 cursor-pointer"
                  >
                    Connect Spotify →
                  </button>
                </div>
              )}

              {/* Flagged Tracks Review */}
              {flaggedTracks.length > 0 && (
                <div className="space-y-2.5">
                  <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-amber-700 dark:text-brass">
                    <SlidersHorizontal className="w-3.5 h-3.5" />
                    <span>Needs quick review ({flaggedTracks.length})</span>
                  </div>

                  {flaggedTracks.map((track) => (
                    <div
                      key={track.track_index}
                      className="rounded-2xl border border-amber-500/30 bg-amber-500/5 p-3.5 text-left"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <p className="text-sm font-semibold">
                            {track.artist} — {track.title}
                          </p>
                          <p className="text-xs text-zinc-500 dark:text-zinc-400">
                            Low confidence ({Math.round((track.confidence ?? 0) * 100)}%). Pick the exact match:
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            setReviewOpenIndex(reviewOpenIndex === track.track_index ? null : track.track_index)
                          }
                          className="px-3 py-1.5 rounded-lg text-xs font-medium bg-zinc-900 dark:bg-zinc-800 text-white shrink-0"
                        >
                          {reviewOpenIndex === track.track_index ? 'Close' : 'Swap Match'}
                        </button>
                      </div>

                      {reviewOpenIndex === track.track_index && track.candidates.length > 0 && (
                        <div className="mt-3 pt-3 border-t border-zinc-200 dark:border-zinc-800 space-y-2">
                          {track.candidates.map((cand) => (
                            <button
                              key={cand.id}
                              type="button"
                              disabled={swappingIndex === track.track_index}
                              onClick={() => handleSelectCandidate(track.track_index, cand.id)}
                              className="w-full flex items-center justify-between p-2.5 rounded-xl bg-white dark:bg-obsidian border border-zinc-200 dark:border-zinc-800 hover:border-brass transition-colors text-left text-xs disabled:opacity-50"
                            >
                              <div className="min-w-0 pr-3">
                                <p className="font-medium truncate">{cand.title}</p>
                                <p className="text-zinc-500 text-[11px]">
                                  {cand.channel}
                                  {cand.duration ? ` · ${cand.duration}` : ''}
                                </p>
                              </div>
                              <span className="font-mono text-spotify shrink-0">
                                {Math.round(cand.score * 100)}%
                              </span>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
