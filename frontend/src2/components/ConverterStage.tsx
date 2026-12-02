import { useRef } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowRight, Link2, X } from 'lucide-react';
import type {
  AlternativeCandidate,
  AuthMode,
  ConnectedAccounts,
  ConversionResult,
  ConversionStage,
  Platform,
  SamplePlaylist,
  TrackItem,
} from '../types';
import { SpotifyLogo, YouTubeLogo } from './BrandMarks';
import { ProgressRing } from './ProgressRing';
import { ConversionResults } from './ConversionResults';

interface ConverterStageProps {
  stage: ConversionStage;
  sourcePlatform: Platform;
  authMode: AuthMode;
  accounts: ConnectedAccounts;
  playlistUrl: string;
  inputError: string | null;
  autoSwitchedNotice: string | null;
  quickSamples: SamplePlaylist[];
  activePlaylistTitle: string;
  currentTrackIndex: number;
  totalTracks: number;
  currentTrack: TrackItem | null;
  lastMatchedTrack: TrackItem | null;
  elapsedMs: number;
  isPaused: boolean;
  fastMode: boolean;
  result: ConversionResult | null;
  inputRef: React.RefObject<HTMLInputElement | null>;
  onSelectPlatform: (platform: Platform) => void;
  onUrlChange: (val: string) => void;
  onSubmit: (e?: React.FormEvent) => void;
  onQuickFillSample: (playlist: SamplePlaylist) => void;
  onTogglePause: () => void;
  onToggleFastMode: () => void;
  onCancelConversion: () => void;
  onReset: () => void;
  onSaveGuestResultToLibrary: () => void;
  onResolveTrack: (trackId: string, candidate: AlternativeCandidate) => void;
  onToggleRemoveTrack: (trackId: string) => void;
}

export function ConverterStage({
  stage,
  sourcePlatform,
  authMode,
  accounts,
  playlistUrl,
  inputError,
  autoSwitchedNotice,
  quickSamples,
  activePlaylistTitle,
  currentTrackIndex,
  totalTracks,
  currentTrack,
  lastMatchedTrack,
  elapsedMs,
  isPaused,
  fastMode,
  result,
  inputRef,
  onSelectPlatform,
  onUrlChange,
  onSubmit,
  onQuickFillSample,
  onTogglePause,
  onToggleFastMode,
  onCancelConversion,
  onReset,
  onSaveGuestResultToLibrary,
  onResolveTrack,
  onToggleRemoveTrack,
}: ConverterStageProps) {
  const formRef = useRef<HTMLFormElement>(null);
  const targetPlatform: Platform = sourcePlatform === 'spotify' ? 'youtube' : 'spotify';

  const isTargetConnected =
    authMode === 'connected' &&
    (targetPlatform === 'youtube' ? accounts.youtube : accounts.spotify);

  const platformGlow =
    sourcePlatform === 'spotify'
      ? 'rgba(29, 185, 84, 0.16)'
      : 'rgba(230, 33, 23, 0.16)';

  const placeholderText =
    sourcePlatform === 'spotify'
      ? 'https://open.spotify.com/playlist/...'
      : 'https://www.youtube.com/playlist?list=...';

  return (
    <div className="relative mx-auto w-full max-w-[920px]">
      <AnimatePresence mode="wait">
        {stage === 'idle' && (
          <motion.div
            key="idle-console"
            initial={{ opacity: 0, scale: 0.96, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.72, filter: 'blur(4px)' }}
            transition={{ duration: 0.32, ease: [0.16, 1, 0.3, 1] }}
            className="relative overflow-hidden rounded-3xl border border-black/[0.09] bg-[#FFFFFF] px-6 py-8 sm:px-10 sm:py-11 dark:border-white/[0.09] dark:bg-[#141418]"
          >
            {/* Subtle platform-tinted top ambient light */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -top-24 left-1/2 h-56 w-[440px] -translate-x-1/2 rounded-full blur-3xl transition-colors duration-500"
              style={{ background: platformGlow }}
            />

            {/* Platform Slider Toggle */}
            <div className="relative flex flex-col items-center">
              <div
                role="radiogroup"
                aria-label="Choose source platform"
                className="relative grid w-full max-w-[332px] grid-cols-2 rounded-2xl border border-black/[0.08] bg-[#F1F1EE] p-1.5 dark:border-white/[0.08] dark:bg-[#0C0C0F]"
              >
                {(['spotify', 'youtube'] as const).map((platform) => {
                  const active = sourcePlatform === platform;
                  return (
                    <button
                      key={platform}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      onClick={() => onSelectPlatform(platform)}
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

              {/* Direction Sub-caption */}
              <div className="mt-3 flex items-center gap-2 text-xs font-medium text-[#5A5A66] dark:text-[#8E8E9C]">
                <span>
                  {sourcePlatform === 'spotify'
                    ? 'Converting from Spotify to YouTube'
                    : 'Converting from YouTube to Spotify'}
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  {isTargetConnected
                    ? `Saves to ${accounts.displayName}’s library`
                    : targetPlatform === 'youtube'
                    ? 'Instant-play guest link'
                    : 'Guest preview'}
                </span>
              </div>

              {/* Dynamic Selected Platform Logo directly above Input Bar */}
              <div className="mt-8 mb-6 flex h-20 items-center justify-center">
                <AnimatePresence mode="wait" initial={false}>
                  {sourcePlatform === 'spotify' ? (
                    <motion.div
                      key="logo-spotify"
                      initial={{ opacity: 0, y: 12, scale: 0.88 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: -12, scale: 0.88 }}
                      transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
                      className="flex flex-col items-center gap-2"
                    >
                      <SpotifyLogo className="h-14 w-14 sm:h-16 sm:w-16" />
                      <span className="font-display text-sm font-semibold tracking-tight text-[#111114] dark:text-[#F5F5F7]">
                        Paste a Spotify playlist
                      </span>
                    </motion.div>
                  ) : (
                    <motion.div
                      key="logo-youtube"
                      initial={{ opacity: 0, y: 12, scale: 0.88 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: -12, scale: 0.88 }}
                      transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
                      className="flex flex-col items-center gap-2.5"
                    >
                      <YouTubeLogo className="h-11 w-16 sm:h-12 sm:w-[70px]" />
                      <span className="font-display text-sm font-semibold tracking-tight text-[#111114] dark:text-[#F5F5F7]">
                        Paste a YouTube playlist
                      </span>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>

              {/* Playlist Link Input Form */}
              <form
                ref={formRef}
                onSubmit={onSubmit}
                className="w-full max-w-[680px]"
                noValidate
              >
                <div
                  className={`flex flex-col gap-2 rounded-2xl border bg-[#F7F7F5] p-2 transition-colors sm:flex-row sm:items-center dark:bg-[#0D0D10] ${
                    inputError
                      ? 'border-[#C81D15] dark:border-[#FF5A52]'
                      : 'border-black/[0.12] focus-within:border-[#111114] dark:border-white/[0.12] dark:focus-within:border-white/[0.38]'
                  }`}
                >
                  <div className="flex flex-1 items-center gap-2.5 pl-3 pr-1 min-w-0">
                    <Link2
                      className="h-4 w-4 shrink-0 text-[#5A5A66] dark:text-[#7E7E8C]"
                      aria-hidden="true"
                    />
                    <input
                      ref={inputRef}
                      type="url"
                      value={playlistUrl}
                      onChange={(e) => onUrlChange(e.target.value)}
                      placeholder={placeholderText}
                      aria-label="Playlist URL"
                      aria-invalid={Boolean(inputError)}
                      className="h-11 w-full bg-transparent font-mono text-xs text-[#111114] placeholder:text-[#7A7A86] focus:outline-none sm:text-[13px] dark:text-[#F5F5F7] dark:placeholder:text-[#666674]"
                    />
                    {playlistUrl && (
                      <button
                        type="button"
                        onClick={() => onUrlChange('')}
                        aria-label="Clear link"
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[#5A5A66] transition-colors hover:bg-black/[0.06] hover:text-[#111114] dark:text-[#8E8E9C] dark:hover:bg-white/[0.08] dark:hover:text-[#F5F5F7]"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    )}
                  </div>

                  <button
                    type="submit"
                    className={`inline-flex h-11 items-center justify-center gap-2 rounded-xl px-6 text-sm font-semibold transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 ${
                      sourcePlatform === 'spotify'
                        ? 'bg-[#1DB954] text-[#0B0B0D] hover:bg-[#18A349] focus-visible:outline-[#1DB954]'
                        : 'bg-[#E62117] text-white hover:bg-[#CC1B12] focus-visible:outline-[#E62117]'
                    }`}
                  >
                    <span>Convert</span>
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>

                {/* Inline Validation / Auto-detection Feedback */}
                <div className="mt-2.5 min-h-[20px] px-1">
                  {inputError ? (
                    <p role="alert" className="text-xs font-medium text-[#C81D15] dark:text-[#FF6B63]">
                      {inputError}
                    </p>
                  ) : autoSwitchedNotice ? (
                    <p className="text-xs font-medium text-[#15803D] dark:text-[#1DB954]">
                      {autoSwitchedNotice}
                    </p>
                  ) : (
                    <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1.5 text-xs text-[#5A5A66] dark:text-[#8E8E9C]">
                      <span>Quick load:</span>
                      {quickSamples.map((sample) => (
                        <button
                          key={sample.id}
                          type="button"
                          onClick={() => onQuickFillSample(sample)}
                          className="font-medium text-[#111114] underline decoration-black/20 underline-offset-4 transition-colors hover:decoration-[#111114] whitespace-nowrap dark:text-[#D5D5DF] dark:decoration-white/20 dark:hover:text-white dark:hover:decoration-white"
                        >
                          {sample.title} ({sample.trackCount})
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </form>
            </div>
          </motion.div>
        )}

        {stage === 'converting' && (
          <ProgressRing
            playlistTitle={activePlaylistTitle}
            sourcePlatform={sourcePlatform}
            targetPlatform={targetPlatform}
            currentIndex={currentTrackIndex}
            totalTracks={totalTracks}
            currentTrack={currentTrack}
            lastMatchedTrack={lastMatchedTrack}
            elapsedMs={elapsedMs}
            isPaused={isPaused}
            fastMode={fastMode}
            onTogglePause={onTogglePause}
            onToggleFastMode={onToggleFastMode}
            onCancel={onCancelConversion}
          />
        )}

        {stage === 'complete' && result && (
          <ConversionResults
            result={result}
            accounts={accounts}
            onReset={onReset}
            onSaveGuestResultToLibrary={onSaveGuestResultToLibrary}
            onResolveTrack={onResolveTrack}
            onToggleRemoveTrack={onToggleRemoveTrack}
          />
        )}
      </AnimatePresence>
    </div>
  );
}
