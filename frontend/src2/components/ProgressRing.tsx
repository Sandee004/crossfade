import { AnimatePresence, motion } from 'motion/react';
import { FastForward, Pause, Play, X } from 'lucide-react';
import type { Platform, TrackItem } from '../types';
import { SpotifyLogo, YouTubeLogo } from './BrandMarks';

interface ProgressRingProps {
  playlistTitle: string;
  sourcePlatform: Platform;
  targetPlatform: Platform;
  currentIndex: number;
  totalTracks: number;
  currentTrack: TrackItem | null;
  lastMatchedTrack: TrackItem | null;
  elapsedMs: number;
  isPaused: boolean;
  fastMode: boolean;
  onTogglePause: () => void;
  onToggleFastMode: () => void;
  onCancel: () => void;
}

const RING_SIZE = 356;
const STROKE_WIDTH = 5;
const RADIUS = 152;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;
const TICK_COUNT = 60;

export function ProgressRing({
  playlistTitle,
  sourcePlatform,
  targetPlatform,
  currentIndex,
  totalTracks,
  currentTrack,
  lastMatchedTrack,
  elapsedMs,
  isPaused,
  fastMode,
  onTogglePause,
  onToggleFastMode,
  onCancel,
}: ProgressRingProps) {
  const safeTotal = Math.max(totalTracks, 1);
  const progress = Math.min(currentIndex / safeTotal, 1);
  const dashOffset = CIRCUMFERENCE * (1 - progress);
  const percent = Math.round(progress * 100);

  // Leading head marker coordinates on the circumference (starting from -90deg top)
  const angleRad = progress * 2 * Math.PI - Math.PI / 2;
  const center = RING_SIZE / 2;
  const headX = center + RADIUS * Math.cos(angleRad);
  const headY = center + RADIUS * Math.sin(angleRad);

  const accentStroke = targetPlatform === 'youtube' ? '#E62117' : '#1DB954';
  const elapsedSec = (elapsedMs / 1000).toFixed(1);

  const phaseText =
    progress < 0.15
      ? 'Reading playlist metadata'
      : progress < 0.92
      ? `Matching on ${targetPlatform === 'youtube' ? 'YouTube' : 'Spotify'}`
      : 'Finalizing track order';

  return (
    <motion.div
      key="progress-ring-stage"
      initial={{ opacity: 0, scale: 0.78 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.92 }}
      transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
      className="flex flex-col items-center justify-center py-4 sm:py-6"
    >
      {/* Playlist context header above ring */}
      <div className="mb-6 flex items-center gap-2.5 text-xs font-medium text-[#5A5A66] dark:text-[#9A9AA8]">
        {sourcePlatform === 'spotify' ? (
          <SpotifyLogo className="h-4 w-4" />
        ) : (
          <YouTubeLogo className="h-3.5 w-5" />
        )}
        <span className="max-w-[200px] truncate font-semibold text-[#111114] dark:text-[#F5F5F7]">
          {playlistTitle}
        </span>
        <span aria-hidden="true">→</span>
        {targetPlatform === 'youtube' ? (
          <YouTubeLogo className="h-3.5 w-5" />
        ) : (
          <SpotifyLogo className="h-4 w-4" />
        )}
      </div>

      {/* Main Circular Progress Ring Instrument */}
      <div className="relative flex h-[304px] w-[304px] items-center justify-center sm:h-[356px] sm:w-[356px]">
        {/* Subtle ambient radial glow matching destination platform */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-6 rounded-full opacity-20 blur-3xl transition-opacity duration-500 dark:opacity-25"
          style={{
            background: `radial-gradient(circle, ${accentStroke} 0%, transparent 70%)`,
          }}
        />

        <svg
          viewBox={`0 0 ${RING_SIZE} ${RING_SIZE}`}
          className="h-full w-full"
          role="progressbar"
          aria-valuenow={currentIndex}
          aria-valuemin={0}
          aria-valuemax={totalTracks}
          aria-label={`Converting ${playlistTitle}: ${currentIndex} of ${totalTracks} tracks`}
        >
          {/* Outer precision tick marks (inspired by studio turntable pitch ring) */}
          {Array.from({ length: TICK_COUNT }).map((_, i) => {
            const tickAngle = (i / TICK_COUNT) * 2 * Math.PI - Math.PI / 2;
            const isMajor = i % 5 === 0;
            const innerR = isMajor ? 164 : 167;
            const outerR = 172;
            const x1 = center + innerR * Math.cos(tickAngle);
            const y1 = center + innerR * Math.sin(tickAngle);
            const x2 = center + outerR * Math.cos(tickAngle);
            const y2 = center + outerR * Math.sin(tickAngle);
            const lit = i / TICK_COUNT <= progress && progress > 0;

            return (
              <line
                key={i}
                x1={x1}
                y1={y1}
                x2={x2}
                y2={y2}
                stroke={lit ? accentStroke : 'currentColor'}
                strokeWidth={isMajor ? 1.5 : 1}
                strokeLinecap="round"
                className={
                  lit
                    ? 'opacity-90 transition-opacity duration-150'
                    : 'text-black/[0.14] dark:text-white/[0.14]'
                }
              />
            );
          })}

          {/* Inner disc subtle surface */}
          <circle
            cx={center}
            cy={center}
            r={RADIUS - 12}
            className="fill-[#FFFFFF] stroke-black/[0.06] dark:fill-[#141418] dark:stroke-white/[0.07]"
            strokeWidth={1}
          />

          {/* Base circular track */}
          <circle
            cx={center}
            cy={center}
            r={RADIUS}
            fill="none"
            className="stroke-black/[0.08] dark:stroke-white/[0.09]"
            strokeWidth={STROKE_WIDTH}
          />

          {/* Active animated progress arc */}
          <circle
            cx={center}
            cy={center}
            r={RADIUS}
            fill="none"
            stroke={accentStroke}
            strokeWidth={STROKE_WIDTH}
            strokeLinecap="round"
            strokeDasharray={CIRCUMFERENCE}
            strokeDashoffset={dashOffset}
            transform={`rotate(-90 ${center} ${center})`}
            style={{ transition: 'stroke-dashoffset 140ms linear' }}
          />

          {/* Crisp leading head marker */}
          {progress > 0 && progress < 1 && (
            <circle
              cx={headX}
              cy={headY}
              r={5.5}
              fill={accentStroke}
              className="stroke-[#F7F7F5] dark:stroke-[#0B0B0D]"
              strokeWidth={2}
            />
          )}
        </svg>

        {/* Centered Live Track & Counter Readout inside the Ring */}
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-10 text-center sm:px-12">
          <span className="text-xs font-medium text-[#5A5A66] dark:text-[#8E8E9C]">
            {isPaused ? 'Paused' : phaseText}
          </span>

          {/* Rolling Song Title + Artist */}
          <div className="mt-3 flex h-[76px] w-full flex-col items-center justify-center overflow-hidden sm:h-[84px]">
            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={currentTrack?.id ?? 'initializing'}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.14, ease: [0.16, 1, 0.3, 1] }}
                className="w-full"
              >
                <p className="font-display line-clamp-2 text-lg font-semibold leading-tight text-[#111114] sm:text-xl dark:text-[#F5F5F7]">
                  {currentTrack ? currentTrack.title : 'Connecting catalog…'}
                </p>
                <p className="mt-1 truncate text-xs font-medium text-[#5A5A66] sm:text-sm dark:text-[#9A9AA8]">
                  {currentTrack ? currentTrack.artist : 'Preparing tracks'}
                </p>
              </motion.div>
            </AnimatePresence>
          </div>

          {/* Primary Live Count Readout */}
          <div className="mt-2 flex items-baseline gap-1.5 font-mono tabular-nums">
            <span className="text-2xl font-medium tracking-tight text-[#111114] sm:text-3xl dark:text-[#F5F5F7]">
              {currentIndex}
            </span>
            <span className="text-base text-[#5A5A66] sm:text-lg dark:text-[#7E7E8C]">
              / {totalTracks}
            </span>
          </div>

          {/* Percentage & Elapsed Time */}
          <div className="mt-1.5 flex items-center gap-2 font-mono text-xs tabular-nums text-[#5A5A66] dark:text-[#8E8E9C]">
            <span>{percent}%</span>
            <span aria-hidden="true">·</span>
            <span>{elapsedSec}s</span>
          </div>
        </div>
      </div>

      {/* Live Last-Matched Strip */}
      <div className="mt-6 h-5 text-center text-xs text-[#5A5A66] dark:text-[#8E8E9C]">
        {lastMatchedTrack ? (
          <span className="inline-flex max-w-[340px] items-center gap-1.5 truncate">
            <span>Matched</span>
            <span aria-hidden="true">·</span>
            <span className="truncate text-[#111114] dark:text-[#D5D5DE]">
              {lastMatchedTrack.title} — {lastMatchedTrack.artist}
            </span>
          </span>
        ) : (
          <span>Scanning audio fingerprints and catalog IDs…</span>
        )}
      </div>

      {/* Interactive Controls below the Ring */}
      <div className="mt-6 flex items-center gap-2">
        <button
          type="button"
          onClick={onTogglePause}
          className="inline-flex h-10 items-center gap-2 rounded-lg border border-black/[0.1] bg-[#FFFFFF] px-4 text-xs font-semibold text-[#111114] transition-colors hover:bg-black/[0.04] whitespace-nowrap shrink-0 dark:border-white/[0.1] dark:bg-[#141418] dark:text-[#F5F5F7] dark:hover:bg-white/[0.06]"
        >
          {isPaused ? (
            <>
              <Play className="h-3.5 w-3.5" aria-hidden="true" />
              Resume
            </>
          ) : (
            <>
              <Pause className="h-3.5 w-3.5" aria-hidden="true" />
              Pause
            </>
          )}
        </button>

        <button
          type="button"
          onClick={onToggleFastMode}
          aria-pressed={fastMode}
          className={`inline-flex h-10 items-center gap-1.5 rounded-lg border px-4 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
            fastMode
              ? 'border-[#111114] bg-[#111114] text-[#F5F5F7] dark:border-[#F5F5F7] dark:bg-[#F5F5F7] dark:text-[#0B0B0D]'
              : 'border-black/[0.1] bg-[#FFFFFF] text-[#111114] hover:bg-black/[0.04] dark:border-white/[0.1] dark:bg-[#141418] dark:text-[#F5F5F7] dark:hover:bg-white/[0.06]'
          }`}
        >
          <FastForward className="h-3.5 w-3.5" aria-hidden="true" />
          {fastMode ? '2× Speed' : 'Speed Up'}
        </button>

        <button
          type="button"
          onClick={onCancel}
          className="inline-flex h-10 items-center gap-1.5 rounded-lg px-3.5 text-xs font-medium text-[#5A5A66] transition-colors hover:bg-black/[0.05] hover:text-[#111114] whitespace-nowrap shrink-0 dark:text-[#9A9AA8] dark:hover:bg-white/[0.06] dark:hover:text-[#F5F5F7]"
        >
          <X className="h-3.5 w-3.5" aria-hidden="true" />
          Cancel
        </button>
      </div>
    </motion.div>
  );
}
