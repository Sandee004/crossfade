import { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowRight, Moon, Sun, User, UserCheck } from 'lucide-react';
import type {
  AlternativeCandidate,
  AuthMode,
  ConnectedAccounts,
  ConversionResult,
  ConversionStage,
  Platform,
  SamplePlaylist,
} from './types';
import {
  SAMPLE_PLAYLISTS,
  buildGuestYouTubeParts,
  detectPlatformFromUrl,
  resolvePlaylistFromInput,
  validatePlaylistUrl,
} from './data/playlists';
import { Header } from './components/Header';
import { ConverterStage } from './components/ConverterStage';
import { SampleDecks } from './components/SampleDecks';
import { HowItWorks } from './components/HowItWorks';
import { AccountModal } from './components/AccountModal';

type Theme = 'dark' | 'light';

export default function App() {
  // Theme: Default dark mode, toggleable to light mode
  const [theme, setTheme] = useState<Theme>('dark');

  // Auth & connected libraries
  const [authMode, setAuthMode] = useState<AuthMode>('guest');
  const [accounts, setAccounts] = useState<ConnectedAccounts>({
    spotify: false,
    youtube: false,
    displayName: 'Alex Rivera',
    handle: '@alexrivera',
  });
  const [accountModalOpen, setAccountModalOpen] = useState(false);

  // Converter input state
  const [sourcePlatform, setSourcePlatform] = useState<Platform>('spotify');
  const [playlistUrl, setPlaylistUrl] = useState('');
  const [inputError, setInputError] = useState<string | null>(null);
  const [autoSwitchedNotice, setAutoSwitchedNotice] = useState<string | null>(null);

  // Conversion lifecycle state
  const [stage, setStage] = useState<ConversionStage>('idle');
  const [activePlaylist, setActivePlaylist] = useState<SamplePlaylist | null>(null);
  const [currentTrackIndex, setCurrentTrackIndex] = useState(0);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const [fastMode, setFastMode] = useState(false);
  const [result, setResult] = useState<ConversionResult | null>(null);
  const [recentResults, setRecentResults] = useState<ConversionResult[]>([]);

  const inputRef = useRef<HTMLInputElement | null>(null);
  const noticeTimerRef = useRef<number | null>(null);

  // Sync `.dark` class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [theme]);

  // Clear notice timer on unmount
  useEffect(() => {
    return () => {
      if (noticeTimerRef.current !== null) {
        window.clearTimeout(noticeTimerRef.current);
      }
    };
  }, []);

  const flashNotice = useCallback((message: string) => {
    setAutoSwitchedNotice(message);
    if (noticeTimerRef.current !== null) {
      window.clearTimeout(noticeTimerRef.current);
    }
    noticeTimerRef.current = window.setTimeout(() => {
      setAutoSwitchedNotice(null);
    }, 3400);
  }, []);

  // Build final ConversionResult from an active playlist
  const finalizeConversion = useCallback(
    (playlist: SamplePlaylist, finalElapsedMs: number) => {
      const targetPlatform: Platform =
        playlist.sourcePlatform === 'spotify' ? 'youtube' : 'spotify';

      const isTargetConnected =
        authMode === 'connected' &&
        (targetPlatform === 'youtube' ? accounts.youtube : accounts.spotify);

      const guestParts =
        targetPlatform === 'youtube' ? buildGuestYouTubeParts(playlist.tracks) : [];

      const slugId = `${playlist.id.replace(/[^a-z0-9]/gi, '').slice(0, 8)}${Date.now()
        .toString(36)
        .slice(-6)}`;

      const targetPlaylistUrl =
        targetPlatform === 'youtube'
          ? `https://www.youtube.com/playlist?list=PLcf_${slugId}`
          : `https://open.spotify.com/playlist/cf${slugId}`;

      const builtResult: ConversionResult = {
        id: `conv-${Date.now()}`,
        playlistTitle: playlist.title,
        curator: playlist.curator,
        coverUrl: playlist.coverUrl,
        cropTight: playlist.cropTight,
        sourcePlatform: playlist.sourcePlatform,
        targetPlatform,
        sourceUrl: playlist.url,
        savedToLibrary: isTargetConnected,
        targetPlaylistUrl,
        guestParts,
        tracks: playlist.tracks.map((t) => ({ ...t })),
        elapsedSeconds: Math.max(finalElapsedMs / 1000, 0.8),
        createdAt: new Date().toLocaleTimeString([], {
          hour: '2-digit',
          minute: '2-digit',
        }),
      };

      setResult(builtResult);
      setRecentResults((prev) => [builtResult, ...prev.slice(0, 3)]);
      setStage('complete');
    },
    [authMode, accounts]
  );

  // Track-by-track realistic conversion timer
  useEffect(() => {
    if (stage !== 'converting' || !activePlaylist || isPaused) {
      return;
    }

    const total = activePlaylist.tracks.length;
    if (currentTrackIndex >= total) {
      const doneTimer = window.setTimeout(() => {
        finalizeConversion(activePlaylist, elapsedMs);
      }, 340);
      return () => window.clearTimeout(doneTimer);
    }

    // Adaptive step duration: crisp readability for normal playlists, smooth pace for 100+ track archives
    const baseDelay = total > 60 ? 78 : total > 25 ? 185 : 225;
    const stepMs = fastMode ? Math.max(38, Math.round(baseDelay * 0.45)) : baseDelay;

    const timer = window.setTimeout(() => {
      setCurrentTrackIndex((prev) => Math.min(prev + 1, total));
      setElapsedMs((prev) => prev + stepMs);
    }, stepMs);

    return () => window.clearTimeout(timer);
  }, [
    stage,
    activePlaylist,
    currentTrackIndex,
    isPaused,
    fastMode,
    elapsedMs,
    finalizeConversion,
  ]);

  const startConversionWithPlaylist = useCallback(
    (playlist: SamplePlaylist) => {
      setSourcePlatform(playlist.sourcePlatform);
      setPlaylistUrl(playlist.url);
      setInputError(null);
      setAutoSwitchedNotice(null);
      setActivePlaylist(playlist);
      setCurrentTrackIndex(0);
      setElapsedMs(0);
      setIsPaused(false);
      setFastMode(false);
      setResult(null);
      setStage('converting');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    []
  );

  const handleSelectPlatform = (platform: Platform) => {
    setSourcePlatform(platform);
    setInputError(null);
    setAutoSwitchedNotice(null);
  };

  const handleUrlChange = (value: string) => {
    setPlaylistUrl(value);
    if (inputError) setInputError(null);

    const detected = detectPlatformFromUrl(value);
    if (detected && detected !== sourcePlatform) {
      setSourcePlatform(detected);
      flashNotice(
        `Detected ${detected === 'spotify' ? 'Spotify' : 'YouTube'} link — switched platform automatically.`
      );
    }
  };

  const handleSubmit = (e?: React.FormEvent) => {
    if (e) e.preventDefault();

    const validation = validatePlaylistUrl(playlistUrl, sourcePlatform);
    if (!validation.valid) {
      setInputError(validation.error ?? 'Enter a valid playlist URL.');
      inputRef.current?.focus();
      return;
    }

    const effectiveSource = validation.detectedPlatform ?? sourcePlatform;
    const resolved = resolvePlaylistFromInput(playlistUrl, effectiveSource);
    startConversionWithPlaylist(resolved);
  };

  const handleQuickFillSample = (sample: SamplePlaylist) => {
    setSourcePlatform(sample.sourcePlatform);
    setPlaylistUrl(sample.url);
    setInputError(null);
    flashNotice(`Loaded "${sample.title}" (${sample.trackCount} tracks) — press Convert to start.`);
    inputRef.current?.focus();
  };

  const handleSelectSampleDeck = (sample: SamplePlaylist, autoStart: boolean) => {
    if (autoStart) {
      startConversionWithPlaylist({
        ...sample,
        tracks: sample.tracks.map((t) => ({ ...t })),
      });
    } else {
      handleQuickFillSample(sample);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const handleCancelConversion = () => {
    setStage('idle');
    setIsPaused(false);
    setCurrentTrackIndex(0);
  };

  const handleReset = () => {
    setStage('idle');
    setResult(null);
    setActivePlaylist(null);
    setCurrentTrackIndex(0);
    setElapsedMs(0);
    setPlaylistUrl('');
    setInputError(null);
    window.setTimeout(() => inputRef.current?.focus(), 120);
  };

  // Account & Mode toggles
  const handleToggleAuthMode = (mode: AuthMode) => {
    setAuthMode(mode);
    if (mode === 'connected' && !accounts.spotify && !accounts.youtube) {
      setAccounts((prev) => ({ ...prev, spotify: true, youtube: true }));
    }
  };

  const handleTogglePlatformAccount = (platform: Platform) => {
    setAccounts((prev) => {
      const next = { ...prev, [platform]: !prev[platform] };
      if (next.spotify || next.youtube) {
        setAuthMode('connected');
      } else {
        setAuthMode('guest');
      }
      return next;
    });
  };

  const handleConnectBoth = () => {
    setAccounts((prev) => ({ ...prev, spotify: true, youtube: true }));
    setAuthMode('connected');
  };

  const handleSwitchToGuest = () => {
    setAuthMode('guest');
  };

  const handleSaveGuestResultToLibrary = () => {
    if (!result) return;
    const target = result.targetPlatform;
    setAccounts((prev) => ({ ...prev, [target]: true }));
    setAuthMode('connected');
    setResult((prev) => (prev ? { ...prev, savedToLibrary: true } : prev));
    setRecentResults((prev) =>
      prev.map((item) =>
        item.id === result.id ? { ...item, savedToLibrary: true } : item
      )
    );
  };

  const handleResolveTrack = (trackId: string, candidate: AlternativeCandidate) => {
    setResult((prev) => {
      if (!prev) return prev;
      const updatedTracks = prev.tracks.map((t) =>
        t.id === trackId
          ? {
              ...t,
              status: 'matched' as const,
              resolved: true,
              matchedTitle: candidate.title,
              matchedChannelOrArtist: candidate.channelOrArtist,
              videoId: candidate.videoId,
            }
          : t
      );
      return {
        ...prev,
        tracks: updatedTracks,
        guestParts:
          prev.targetPlatform === 'youtube'
            ? buildGuestYouTubeParts(updatedTracks)
            : prev.guestParts,
      };
    });
  };

  const handleToggleRemoveTrack = (trackId: string) => {
    setResult((prev) => {
      if (!prev) return prev;
      const updatedTracks = prev.tracks.map((t) =>
        t.id === trackId ? { ...t, removed: !t.removed } : t
      );
      return {
        ...prev,
        tracks: updatedTracks,
        guestParts:
          prev.targetPlatform === 'youtube'
            ? buildGuestYouTubeParts(updatedTracks)
            : prev.guestParts,
      };
    });
  };

  const handleNavigateSection = (sectionId: string) => {
    if (sectionId === 'converter') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    const el = document.getElementById(sectionId);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const handleIntroStartGuest = () => {
    setAuthMode('guest');
    if (stage !== 'idle') {
      handleReset();
    } else {
      inputRef.current?.focus();
    }
  };

  const handleIntroConnect = () => {
    setAccountModalOpen(true);
  };

  const currentTrack =
    activePlaylist && currentTrackIndex < activePlaylist.tracks.length
      ? activePlaylist.tracks[currentTrackIndex]
      : activePlaylist && activePlaylist.tracks.length > 0
      ? activePlaylist.tracks[activePlaylist.tracks.length - 1]
      : null;

  const lastMatchedTrack =
    activePlaylist && currentTrackIndex > 0
      ? activePlaylist.tracks[currentTrackIndex - 1]
      : null;

  const isConnectedActive =
    authMode === 'connected' && (accounts.spotify || accounts.youtube);

  return (
    <div className="min-h-screen bg-[#F7F7F5] text-[#111114] transition-colors duration-200 dark:bg-[#0B0B0D] dark:text-[#F5F5F7]">
      <Header
        authMode={authMode}
        accounts={accounts}
        onOpenAccountModal={() => setAccountModalOpen(true)}
        onNavigateSection={handleNavigateSection}
      />

      <main id="converter" className="mx-auto max-w-[1200px] px-6 pt-6 pb-16 sm:pt-8">
        {/* Studio Workspace Control Strip (Guest vs Signed-In Toggle + Light/Dark Switch) */}
        <div className="mx-auto mb-8 flex max-w-[920px] flex-wrap items-center justify-between gap-3">
          {/* Interactive Guest vs Signed-In Segmented Control */}
          <div
            role="group"
            aria-label="Session mode"
            className="inline-flex items-center gap-1 rounded-xl border border-black/[0.08] bg-[#EFEFED] p-1 dark:border-white/[0.08] dark:bg-[#141418]"
          >
            <button
              type="button"
              onClick={() => handleToggleAuthMode('guest')}
              aria-pressed={!isConnectedActive}
              className={`inline-flex h-9 items-center gap-2 rounded-lg px-3.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                !isConnectedActive
                  ? 'bg-[#FFFFFF] text-[#111114] shadow-xs dark:bg-[#23232A] dark:text-[#F5F5F7]'
                  : 'text-[#5A5A66] hover:text-[#111114] dark:text-[#8E8E9C] dark:hover:text-[#F5F5F7]'
              }`}
            >
              <User className="h-3.5 w-3.5" aria-hidden="true" />
              Guest Mode
            </button>
            <button
              type="button"
              onClick={() => handleToggleAuthMode('connected')}
              aria-pressed={isConnectedActive}
              className={`inline-flex h-9 items-center gap-2 rounded-lg px-3.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                isConnectedActive
                  ? 'bg-[#FFFFFF] text-[#111114] shadow-xs dark:bg-[#23232A] dark:text-[#F5F5F7]'
                  : 'text-[#5A5A66] hover:text-[#111114] dark:text-[#8E8E9C] dark:hover:text-[#F5F5F7]'
              }`}
            >
              <UserCheck className="h-3.5 w-3.5" aria-hidden="true" />
              Signed In
            </button>
          </div>

          {/* Interactive Dark / Light Theme Switch */}
          <div
            role="group"
            aria-label="Color theme"
            className="inline-flex items-center gap-1 rounded-xl border border-black/[0.08] bg-[#EFEFED] p-1 dark:border-white/[0.08] dark:bg-[#141418]"
          >
            <button
              type="button"
              onClick={() => setTheme('dark')}
              aria-pressed={theme === 'dark'}
              className={`inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                theme === 'dark'
                  ? 'bg-[#FFFFFF] text-[#111114] shadow-xs dark:bg-[#23232A] dark:text-[#F5F5F7]'
                  : 'text-[#5A5A66] hover:text-[#111114] dark:text-[#8E8E9C] dark:hover:text-[#F5F5F7]'
              }`}
            >
              <Moon className="h-3.5 w-3.5" aria-hidden="true" />
              Dark
            </button>
            <button
              type="button"
              onClick={() => setTheme('light')}
              aria-pressed={theme === 'light'}
              className={`inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                theme === 'light'
                  ? 'bg-[#FFFFFF] text-[#111114] shadow-xs dark:bg-[#23232A] dark:text-[#F5F5F7]'
                  : 'text-[#5A5A66] hover:text-[#111114] dark:text-[#8E8E9C] dark:hover:text-[#F5F5F7]'
              }`}
            >
              <Sun className="h-3.5 w-3.5" aria-hidden="true" />
              Light
            </button>
          </div>
        </div>

        {/* Inviting Intro (shown cleanly when idle, smoothly yields focus during conversion & results) */}
        <AnimatePresence initial={false}>
          {stage === 'idle' && (
            <motion.section
              key="hero-intro"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -12 }}
              transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
              className="mx-auto mb-10 max-w-2xl text-center"
            >
              <h1
                className="font-display text-4xl font-semibold tracking-tight text-[#111114] sm:text-5xl dark:text-[#F5F5F7]"
                style={{ textWrap: 'balance' }}
              >
                Move any playlist between Spotify and YouTube.
              </h1>
              <p className="mx-auto mt-4 max-w-xl text-base leading-relaxed text-[#5A5A66] dark:text-[#9A9AA8]">
                Drop a link to get an instant-play queue with zero signup, or connect your library to save playlists directly.
              </p>

              <div className="mt-6 flex flex-wrap items-center justify-center gap-4 text-sm">
                <button
                  type="button"
                  onClick={handleIntroStartGuest}
                  className="inline-flex h-10 items-center gap-1.5 font-semibold text-[#111114] underline decoration-black/25 underline-offset-4 transition-colors hover:decoration-[#111114] whitespace-nowrap dark:text-[#F5F5F7] dark:decoration-white/25 dark:hover:decoration-white"
                >
                  Continue as Guest
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </button>
                <span aria-hidden="true" className="text-[#9A9AA8]">
                  ·
                </span>
                <button
                  type="button"
                  onClick={handleIntroConnect}
                  className="inline-flex h-10 items-center font-medium text-[#5A5A66] transition-colors hover:text-[#111114] whitespace-nowrap dark:text-[#9A9AA8] dark:hover:text-[#F5F5F7]"
                >
                  {isConnectedActive
                    ? `Connected as ${accounts.displayName}`
                    : 'Connect Spotify or YouTube'}
                </button>
              </div>
            </motion.section>
          )}
        </AnimatePresence>

        {/* Focal Converter / Morphing Progress Ring / Results Console */}
        <ConverterStage
          stage={stage}
          sourcePlatform={sourcePlatform}
          authMode={authMode}
          accounts={accounts}
          playlistUrl={playlistUrl}
          inputError={inputError}
          autoSwitchedNotice={autoSwitchedNotice}
          quickSamples={SAMPLE_PLAYLISTS.slice(0, 3)}
          activePlaylistTitle={activePlaylist?.title ?? ''}
          currentTrackIndex={currentTrackIndex}
          totalTracks={activePlaylist?.tracks.length ?? 0}
          currentTrack={currentTrack}
          lastMatchedTrack={lastMatchedTrack}
          elapsedMs={elapsedMs}
          isPaused={isPaused}
          fastMode={fastMode}
          result={result}
          inputRef={inputRef}
          onSelectPlatform={handleSelectPlatform}
          onUrlChange={handleUrlChange}
          onSubmit={handleSubmit}
          onQuickFillSample={handleQuickFillSample}
          onTogglePause={() => setIsPaused((p) => !p)}
          onToggleFastMode={() => setFastMode((f) => !f)}
          onCancelConversion={handleCancelConversion}
          onReset={handleReset}
          onSaveGuestResultToLibrary={handleSaveGuestResultToLibrary}
          onResolveTrack={handleResolveTrack}
          onToggleRemoveTrack={handleToggleRemoveTrack}
        />

        {/* Recent session conversions strip (only when idle & user has already converted a deck) */}
        {stage === 'idle' && recentResults.length > 0 && (
          <div className="mx-auto mt-6 flex max-w-[920px] flex-wrap items-center justify-between gap-3 rounded-2xl border border-black/[0.07] bg-[#FFFFFF] px-5 py-3.5 dark:border-white/[0.07] dark:bg-[#141418]">
            <span className="text-xs font-medium text-[#5A5A66] dark:text-[#8E8E9C]">
              Recent this session
            </span>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              {recentResults.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setResult(item);
                    setStage('complete');
                  }}
                  className="text-xs font-semibold text-[#111114] underline decoration-black/20 underline-offset-4 transition-colors hover:decoration-[#111114] whitespace-nowrap dark:text-[#E5E5EE] dark:decoration-white/20 dark:hover:decoration-white"
                >
                  {item.playlistTitle} ({item.tracks.length})
                </button>
              ))}
            </div>
          </div>
        )}
      </main>

      {/* Curated Sample Decks Showcase */}
      <SampleDecks
        playlists={SAMPLE_PLAYLISTS}
        onSelectPlaylist={handleSelectSampleDeck}
      />

      {/* How Guest Mode & Library Sync Work */}
      <HowItWorks
        authMode={authMode}
        onChooseGuest={() => {
          setAuthMode('guest');
          handleNavigateSection('converter');
          window.setTimeout(() => inputRef.current?.focus(), 250);
        }}
        onChooseConnect={() => setAccountModalOpen(true)}
      />

      {/* Quiet Editorial Footer */}
      <footer className="border-t border-black/[0.08] dark:border-white/[0.08]">
        <div className="mx-auto flex max-w-[1200px] flex-col items-start justify-between gap-4 px-6 py-8 sm:flex-row sm:items-center">
          <div className="flex items-center gap-3 text-xs text-[#5A5A66] dark:text-[#8E8E9C]">
            <span className="font-display text-sm font-semibold text-[#111114] dark:text-[#F5F5F7]">
              Crossfade
            </span>
            <span aria-hidden="true">·</span>
            <span>Spotify and YouTube playlist transfers</span>
          </div>

          <div className="flex items-center gap-6 text-xs text-[#5A5A66] dark:text-[#8E8E9C]">
            <button
              type="button"
              onClick={() => handleNavigateSection('converter')}
              className="transition-colors hover:text-[#111114] dark:hover:text-[#F5F5F7]"
            >
              Converter
            </button>
            <button
              type="button"
              onClick={() => handleNavigateSection('sample-decks')}
              className="transition-colors hover:text-[#111114] dark:hover:text-[#F5F5F7]"
            >
              Sample Decks
            </button>
            <button
              type="button"
              onClick={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
              className="transition-colors hover:text-[#111114] dark:hover:text-[#F5F5F7]"
            >
              Switch to {theme === 'dark' ? 'Light' : 'Dark'} Mode
            </button>
          </div>
        </div>
      </footer>

      {/* Connected Account Modal */}
      <AccountModal
        open={accountModalOpen}
        authMode={authMode}
        accounts={accounts}
        onClose={() => setAccountModalOpen(false)}
        onTogglePlatformAccount={handleTogglePlatformAccount}
        onSwitchToGuest={handleSwitchToGuest}
        onConnectBoth={handleConnectBoth}
      />
    </div>
  );
}
