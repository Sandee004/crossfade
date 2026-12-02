import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertCircle,
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Link2,
  RefreshCw,
  SlidersHorizontal,
  Sparkles,
  X,
} from 'lucide-react';
import { DEMO_PLAYLISTS, type Platform, type TrackItem } from '../data/mockTracks';
import { SpotifyLogo, YouTubeLogo } from './PlatformLogos';

type Stage = 'input' | 'converting' | 'done';

interface ConverterCardProps {
  isConnected: boolean;
  onConnectAccount: () => void;
}

export const ConverterCard: React.FC<ConverterCardProps> = ({
  isConnected,
  onConnectAccount,
}) => {
  const [sourcePlatform, setSourcePlatform] = useState<Platform>('spotify');
  const [urlInput, setUrlInput] = useState<string>('');
  const [stage, setStage] = useState<Stage>('input');

  const [tracks, setTracks] = useState<TrackItem[]>([]);
  const [matchedCount, setMatchedCount] = useState<number>(0);
  const [elapsedSeconds, setElapsedSeconds] = useState<number>(0);
  const [activeTrackIndex, setActiveTrackIndex] = useState<number>(0);
  const [copiedLink, setCopiedLink] = useState<boolean>(false);
  const [reviewOpenId, setReviewOpenId] = useState<string | null>(null);

  const timerRef = useRef<number | null>(null);
  const stepRef = useRef<number | null>(null);

  const targetPlatform: Platform = sourcePlatform === 'spotify' ? 'youtube' : 'spotify';
  const activeDemo = DEMO_PLAYLISTS[sourcePlatform];

  const hasValidInput = urlInput.trim().length > 8;

  const clearTimers = () => {
    if (timerRef.current) window.clearInterval(timerRef.current);
    if (stepRef.current) window.clearInterval(stepRef.current);
  };

  useEffect(() => {
    return () => clearTimers();
  }, []);

  const handlePlatformChange = (next: Platform) => {
    if (stage !== 'input') return;
    setSourcePlatform(next);
    setUrlInput('');
  };

  const handleUseDemoLink = () => {
    setUrlInput(activeDemo.url);
  };

  const startConversion = (e: React.FormEvent) => {
    e.preventDefault();
    if (!hasValidInput) return;

    const playlistTracks = activeDemo.tracks.map((t) => ({ ...t }));
    setTracks(playlistTracks);
    setMatchedCount(0);
    setActiveTrackIndex(0);
    setElapsedSeconds(0);
    setReviewOpenId(null);
    setStage('converting');

    clearTimers();

    timerRef.current = window.setInterval(() => {
      setElapsedSeconds((prev) => prev + 1);
    }, 1000);

    let index = 0;
    stepRef.current = window.setInterval(() => {
      index += 1;
      setMatchedCount(index);
      setActiveTrackIndex(Math.min(index, playlistTracks.length - 1));

      if (index >= playlistTracks.length) {
        clearTimers();
        window.setTimeout(() => {
          setStage('done');
        }, 450);
      }
    }, 520);
  };

  const handleReset = () => {
    clearTimers();
    setStage('input');
    setMatchedCount(0);
    setElapsedSeconds(0);
    setReviewOpenId(null);
  };

  const handleSelectCandidate = (trackId: string, candidateId: string) => {
    setTracks((prev) =>
      prev.map((track) =>
        track.id === trackId
          ? { ...track, selectedCandidateId: candidateId, needsReview: false, confidence: 0.96 }
          : track
      )
    );
    setReviewOpenId(null);
  };

  const progressRatio = tracks.length > 0 ? matchedCount / tracks.length : 0;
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

  const currentTrack = tracks[activeTrackIndex];
  const flaggedTracks = tracks.filter((t) => t.needsReview);
  const guestWatchUrl = useMemo(() => {
    const ids = tracks.map((t) => t.youtubeId).join(',');
    return `https://www.youtube.com/watch_videos?video_ids=${ids}`;
  }, [tracks]);

  const handleCopyGuestLink = () => {
    navigator.clipboard?.writeText(guestWatchUrl);
    setCopiedLink(true);
    window.setTimeout(() => setCopiedLink(false), 2000);
  };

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
              {stage === 'done' && `COMPLETE // ${tracks.length} TRACKS RESOLVED`}
            </span>
          </div>
          <span>{isConnected ? 'SYNC: LIBRARY' : 'MODE: GUEST LINK'}</span>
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
              <form onSubmit={startConversion} className="w-full max-w-lg space-y-4">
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
                    disabled={!hasValidInput}
                    className={`absolute right-2 px-4 py-2.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-all ${
                      hasValidInput
                        ? 'bg-zinc-900 dark:bg-[#F4F2EC] text-white dark:text-obsidian hover:opacity-90 cursor-pointer'
                        : 'bg-zinc-200 dark:bg-zinc-800 text-zinc-400 dark:text-zinc-600 cursor-not-allowed'
                    }`}
                  >
                    <span>Convert</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>

                {/* Live Playlist Preview Pill or Quick Demo Trigger */}
                {hasValidInput ? (
                  <div className="flex items-center justify-between p-3 rounded-2xl bg-zinc-100/90 dark:bg-obsidian/80 border border-zinc-200 dark:border-zinc-800 text-left">
                    <div className="flex items-center gap-3 min-w-0">
                      <img
                        src={activeDemo.coverUrl}
                        alt={activeDemo.name}
                        className="w-11 h-11 rounded-xl object-cover shrink-0"
                      />
                      <div className="min-w-0">
                        <p className="text-sm font-semibold truncate">{activeDemo.name}</p>
                        <p className="text-xs text-zinc-500 dark:text-zinc-400 font-mono">
                          {activeDemo.tracks.length} tracks · Ready to match
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setUrlInput('')}
                      className="p-1.5 text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200"
                      aria-label="Clear link"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                ) : (
                  <div className="flex items-center justify-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={handleUseDemoLink}
                      className="inline-flex items-center gap-1.5 text-xs text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white transition-colors underline underline-offset-4"
                    >
                      <Sparkles className="w-3.5 h-3.5 text-brass" />
                      Try with a sample {sourcePlatform === 'spotify' ? 'Spotify' : 'YouTube'} playlist
                    </button>
                  </div>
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
                      /{tracks.length}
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

              {/* Live Match Ticker */}
              <div className="w-full max-w-md mt-7 space-y-2 text-left">
                {tracks.slice(Math.max(0, matchedCount - 3), matchedCount).map((track) => (
                  <div
                    key={track.id}
                    className="flex items-center justify-between px-3.5 py-2 rounded-xl bg-zinc-100/80 dark:bg-obsidian/80 border border-zinc-200/70 dark:border-zinc-800/80 text-xs"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      {track.needsReview ? (
                        <AlertCircle className="w-3.5 h-3.5 text-brass shrink-0" />
                      ) : (
                        <Check className="w-3.5 h-3.5 text-spotify shrink-0" />
                      )}
                      <span className="truncate font-medium">
                        {track.artist} — {track.title}
                      </span>
                    </div>
                    <span className="font-mono text-[11px] text-zinc-400 shrink-0 ml-2">
                      {Math.round(track.confidence * 100)}%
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
                  <div className="w-12 h-12 rounded-2xl bg-spotify/15 text-spotify flex items-center justify-center shrink-0">
                    <CheckCircle2 className="w-6 h-6" />
                  </div>
                  <div>
                    <h3 className="font-display font-bold text-xl">{activeDemo.name}</h3>
                    <p className="text-xs font-mono text-zinc-500 dark:text-zinc-400">
                      {tracks.length - flaggedTracks.length} auto-matched · {flaggedTracks.length} need review · {formattedTime}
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

              {/* Action Area: Connected Library vs Guest Link */}
              {isConnected ? (
                <div className="p-5 rounded-2xl bg-zinc-100/80 dark:bg-obsidian border border-zinc-200 dark:border-zinc-800 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                  <div>
                    <p className="text-sm font-semibold">
                      Saved directly to your {targetPlatform === 'youtube' ? 'YouTube' : 'Spotify'} library
                    </p>
                    <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                      Created as an unlisted playlist under your connected account.
                    </p>
                  </div>
                  <a
                    href={guestWatchUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-zinc-900 dark:bg-[#F4F2EC] text-white dark:text-obsidian text-xs font-semibold hover:opacity-90 transition-opacity shrink-0"
                  >
                    Open in {targetPlatform === 'youtube' ? 'YouTube' : 'Spotify'}
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="p-5 rounded-2xl bg-zinc-100/80 dark:bg-obsidian border border-zinc-200 dark:border-zinc-800 space-y-4">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div>
                        <span className="inline-block text-[10px] font-mono uppercase tracking-widest px-2 py-0.5 rounded bg-brass/15 text-amber-700 dark:text-brass mb-1.5">
                          Guest Instant-Play Link
                        </span>
                        <p className="text-sm font-semibold">
                          Part 1 ({tracks.length} tracks ready to play — no login required)
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={handleCopyGuestLink}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-zinc-300 dark:border-zinc-700 text-xs font-medium hover:bg-zinc-200/60 dark:hover:bg-zinc-800 transition-colors"
                        >
                          {copiedLink ? <Check className="w-3.5 h-3.5 text-spotify" /> : <Copy className="w-3.5 h-3.5" />}
                          {copiedLink ? 'Copied' : 'Copy'}
                        </button>
                        <a
                          href={guestWatchUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-zinc-900 dark:bg-[#F4F2EC] text-white dark:text-obsidian text-xs font-semibold hover:opacity-90 transition-opacity"
                        >
                          Launch Playlist
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      </div>
                    </div>
                  </div>

                  {/* Soft Upsell to Save Permanently */}
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-3 rounded-2xl border border-dashed border-zinc-300 dark:border-zinc-700 text-xs">
                    <span className="text-zinc-600 dark:text-zinc-400">
                      Want this saved permanently to your library? Your matched tracks are already cached.
                    </span>
                    <button
                      type="button"
                      onClick={onConnectAccount}
                      className="font-semibold text-zinc-900 dark:text-brass hover:underline shrink-0 text-left sm:text-right"
                    >
                      Connect Account →
                    </button>
                  </div>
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
                      key={track.id}
                      className="rounded-2xl border border-amber-500/30 bg-amber-500/5 p-3.5 text-left"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <p className="text-sm font-semibold">
                            {track.artist} — {track.title}
                          </p>
                          <p className="text-xs text-zinc-500 dark:text-zinc-400">
                            Multiple versions found (studio vs. live/remix). Pick the exact match:
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setReviewOpenId(reviewOpenId === track.id ? null : track.id)}
                          className="px-3 py-1.5 rounded-lg text-xs font-medium bg-zinc-900 dark:bg-zinc-800 text-white shrink-0"
                        >
                          {reviewOpenId === track.id ? 'Close' : 'Swap Match'}
                        </button>
                      </div>

                      {reviewOpenId === track.id && track.candidates && (
                        <div className="mt-3 pt-3 border-t border-zinc-200 dark:border-zinc-800 space-y-2">
                          {track.candidates.map((cand) => (
                            <button
                              key={cand.id}
                              type="button"
                              onClick={() => handleSelectCandidate(track.id, cand.id)}
                              className="w-full flex items-center justify-between p-2.5 rounded-xl bg-white dark:bg-obsidian border border-zinc-200 dark:border-zinc-800 hover:border-brass transition-colors text-left text-xs"
                            >
                              <div className="min-w-0 pr-3">
                                <p className="font-medium truncate">{cand.title}</p>
                                <p className="text-zinc-500 text-[11px]">
                                  {cand.channel} · {cand.duration}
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
