import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Camera,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Link2,
  Loader2,
  Plus,
  RefreshCw,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  ApiHttpError,
  exportConversionJob,
  getConversionJob,
  previewScreenshotImage,
  previewSpotifyLink,
  resumeConversionJob,
  startConversionJob,
  subscribeConversionStream,
  swapTrackMatch,
} from '../api/client';
import { extractTracksWithBrowserOcr } from '../utils/ocrExtractor';
import type {
  AuthStatusResponse,
  EditableTrack,
  ExportLink,
  InputMode,
  JobTrackOut,
  SourceType,
} from '../types/crossfade';

type StudioStage = 'idle' | 'scanning' | 'ready_review' | 'converting' | 'done';

const ACTIVE_JOB_STORAGE_KEY = 'crossfade_v2_active_job_id';
const MAX_SCREENSHOT_FILES = 4;

interface UploadedScreenshot {
  id: string;
  name: string;
  previewUrl: string;
  status: 'pending' | 'scanning' | 'done' | 'error';
  method?: 'ai' | 'ocr';
  label?: string;
}

interface StudioPageProps {
  initialMode: InputMode;
  authStatus: AuthStatusResponse | null;
  onOpenConnectModal: (notice?: string) => void;
  onJobUpdated: () => void;
  selectedJobId?: string | null;
  onClearSelectedJob?: () => void;
}

export const StudioPage: React.FC<StudioPageProps> = ({
  initialMode,
  authStatus,
  onOpenConnectModal,
  onJobUpdated,
  selectedJobId,
  onClearSelectedJob,
}) => {
  const [inputMode, setInputMode] = useState<InputMode>(initialMode);
  const [stage, setStage] = useState<StudioStage>('idle');

  // Input / manifest state
  const [urlInput, setUrlInput] = useState('');
  const [coverUrl, setCoverUrl] = useState<string | null>(null);
  const [uploadedScreenshots, setUploadedScreenshots] = useState<UploadedScreenshot[]>([]);
  const [scanMethod, setScanMethod] = useState<'ai' | 'ocr' | null>(null);
  const [scanStatusLabel, setScanStatusLabel] = useState<string | null>(null);
  const [ocrProgress, setOcrProgress] = useState<number>(0);
  const [isDragging, setIsDragging] = useState(false);
  const [playlistName, setPlaylistName] = useState('Crossfade Playlist');
  const [sourceType, setSourceType] = useState<SourceType>(
    initialMode === 'link' ? 'spotify_link' : 'screenshot'
  );
  const [editableTracks, setEditableTracks] = useState<EditableTrack[]>([]);
  const [newSongTitle, setNewSongTitle] = useState('');
  const [newSongArtist, setNewSongArtist] = useState('');
  const [inputLoading, setInputLoading] = useState(false);
  const [inputError, setInputError] = useState<string | null>(null);

  // Live conversion / job state
  const [jobId, setJobId] = useState<string | null>(null);
  const [resolvedTracks, setResolvedTracks] = useState<JobTrackOut[]>([]);
  const [totalTracks, setTotalTracks] = useState(0);
  const [matchedCount, setMatchedCount] = useState(0);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [currentTrack, setCurrentTrack] = useState<{ title: string; artist: string } | null>(null);
  const [startingJob, setStartingJob] = useState(false);
  const [jobError, setJobError] = useState<string | null>(null);

  // Export & review state
  const [exportLinks, setExportLinks] = useState<ExportLink[]>([]);
  const [connectedPlaylistUrls, setConnectedPlaylistUrls] = useState<{
    ytMusicUrl: string;
    youtubeUrl: string;
  } | null>(null);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const [copiedPart, setCopiedPart] = useState<number | null>(null);
  const [openSwapIndex, setOpenSwapIndex] = useState<number | null>(null);
  const [swappingIndex, setSwappingIndex] = useState<number | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const timerRef = useRef<number | null>(null);
  const streamCloseRef = useRef<(() => void) | null>(null);
  const isConnectedRef = useRef<boolean>(false);
  const uploadedScreenshotsRef = useRef<UploadedScreenshot[]>([]);
  uploadedScreenshotsRef.current = uploadedScreenshots;
  const trackSourceMapRef = useRef<Record<string, string>>({});
  const playlistNameRef = useRef(playlistName);
  playlistNameRef.current = playlistName;
  const editableTracksRef = useRef(editableTracks);
  editableTracksRef.current = editableTracks;

  const isConnected = Boolean(authStatus?.google.connected);
  isConnectedRef.current = isConnected;

  useEffect(() => {
    setInputMode(initialMode);
    setSourceType(initialMode === 'link' ? 'spotify_link' : 'screenshot');
  }, [initialMode]);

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

  const startTimer = useCallback(() => {
    stopTimer();
    timerRef.current = window.setInterval(() => {
      setElapsedSeconds((s) => s + 1);
    }, 1000);
  }, [stopTimer]);

  useEffect(() => {
    return () => {
      stopTimer();
      closeStream();
      uploadedScreenshotsRef.current.forEach((shot) => {
        URL.revokeObjectURL(shot.previewUrl);
      });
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
            if (evt.title) {
              setCurrentTrack({ title: evt.title, artist: evt.artist ?? '' });
            }

            if (typeof evt.track_index === 'number') {
              const incoming: JobTrackOut = {
                id: evt.track_id ?? evt.track_index,
                track_index: evt.track_index,
                title: evt.title ?? 'Unknown Track',
                artist: evt.artist ?? '',
                duration: evt.duration ?? '',
                matched_id: evt.matched_id ?? null,
                confidence: evt.confidence ?? 0,
                status: (evt.status as JobTrackOut['status']) ?? 'matched',
                needs_review: Boolean(evt.needs_review),
                candidates: evt.candidates ?? [],
              };

              setResolvedTracks((prev) => {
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
              setResolvedTracks(detail.tracks);
              setTotalTracks(detail.total_tracks);
              setMatchedCount(detail.processed_tracks);
              setPlaylistName(detail.playlist_name);
              setExportLinks(detail.result_links);
              setSourceType(detail.source_type);
              setInputMode(detail.source_type === 'spotify_link' ? 'link' : 'screenshot');
              setEditableTracks(
                detail.tracks.map((t) => ({
                  id: `job-${t.track_index}`,
                  title: t.title,
                  artist: t.artist,
                  duration: t.duration,
                  duration_sec: t.duration_sec,
                }))
              );

              const flagged = detail.tracks.filter((t) => t.needs_review);
              const matched = detail.tracks.filter((t) => t.matched_id);
              if (isConnectedRef.current && flagged.length === 0 && matched.length > 0) {
                try {
                  const exp = await exportConversionJob(
                    activeJobId,
                    'connected',
                    detail.playlist_name,
                    false
                  );
                  if (exp.yt_music_url && exp.youtube_url) {
                    setConnectedPlaylistUrls({
                      ytMusicUrl: exp.yt_music_url,
                      youtubeUrl: exp.youtube_url,
                    });
                  }
                } catch {
                  // user can click Save to YouTube manually
                }
              }
            } catch {
              if (evt.result_links) {
                setExportLinks(evt.result_links);
              }
            }
            setStage('done');
            onJobUpdated();
          } else if (evt.event === 'error') {
            stopTimer();
            closeStream();
            setJobError(evt.error || 'Conversion stopped early. Click Resume to continue.');
            onJobUpdated();
          }
        },
        onConnectionError: async () => {
          try {
            const detail = await getConversionJob(activeJobId);
            if (detail.status === 'completed') {
              stopTimer();
              setResolvedTracks(detail.tracks);
              setTotalTracks(detail.total_tracks);
              setMatchedCount(detail.processed_tracks);
              setExportLinks(detail.result_links);
              setStage('done');
              onJobUpdated();
              return;
            }
            if (detail.status === 'failed') {
              stopTimer();
              setJobError(detail.error_message || 'Conversion failed.');
              return;
            }
          } catch {
            // fallback error below
          }
          stopTimer();
          setJobError('Live stream disconnected. Click Resume to continue from your last checkpoint.');
        },
      });
    },
    [closeStream, onJobUpdated, stopTimer]
  );

  const loadExistingJob = useCallback(
    async (targetJobId: string) => {
      try {
        const detail = await getConversionJob(targetJobId);
        window.sessionStorage.setItem(ACTIVE_JOB_STORAGE_KEY, detail.job_id);
        setJobId(detail.job_id);
        setSourceType(detail.source_type);
        setInputMode(detail.source_type === 'spotify_link' ? 'link' : 'screenshot');
        if (detail.source_url) setUrlInput(detail.source_url);
        setPlaylistName(detail.playlist_name);
        setCoverUrl(detail.cover_url ?? null);
        setResolvedTracks(detail.tracks);
        setEditableTracks(
          detail.tracks.map((t) => ({
            id: `job-${t.track_index}`,
            title: t.title,
            artist: t.artist,
            duration: t.duration,
            duration_sec: t.duration_sec,
          }))
        );
        setTotalTracks(detail.total_tracks);
        setMatchedCount(detail.processed_tracks);
        setExportLinks(detail.result_links);
        setConnectedPlaylistUrls(null);

        if (detail.status === 'completed') {
          setStage('done');
        } else if (detail.status === 'running' || detail.status === 'pending') {
          setStage('converting');
          startTimer();
          attachStream(detail.job_id);
        } else if (detail.status === 'failed') {
          setStage('converting');
          setJobError(detail.error_message || 'Previous conversion interrupted.');
        }
      } catch {
        window.sessionStorage.removeItem(ACTIVE_JOB_STORAGE_KEY);
      }
    },
    [attachStream, startTimer]
  );

  // Load selected Archive job or restore saved session job across OAuth redirect
  useEffect(() => {
    if (selectedJobId) {
      loadExistingJob(selectedJobId).finally(() => {
        onClearSelectedJob?.();
      });
      return;
    }
    const saved = window.sessionStorage.getItem(ACTIVE_JOB_STORAGE_KEY);
    if (saved) {
      loadExistingJob(saved);
    }
  }, [selectedJobId, loadExistingJob, onClearSelectedJob]);

  const handleImagesUpload = useCallback(async (incomingFiles: File[]) => {
    const imageFiles = incomingFiles.filter((file) => file.type.startsWith('image/'));
    if (imageFiles.length === 0) {
      if (incomingFiles.length > 0) {
        setInputError('Please select PNG, JPG, or WEBP screenshot images.');
      }
      return;
    }

    const remainingSlots = MAX_SCREENSHOT_FILES - uploadedScreenshotsRef.current.length;
    if (remainingSlots <= 0) {
      setInputError(`Maximum ${MAX_SCREENSHOT_FILES} screenshots per playlist. Remove one to add another.`);
      return;
    }

    const acceptedFiles = imageFiles.slice(0, remainingSlots);
    const truncatedNotice =
      imageFiles.length > remainingSlots
        ? `Added ${remainingSlots} screenshot${remainingSlots === 1 ? '' : 's'} (max ${MAX_SCREENSHOT_FILES} per playlist).`
        : null;

    setInputError(truncatedNotice);
    setJobError(null);
    setExportError(null);
    setConnectedPlaylistUrls(null);
    setSourceType('screenshot');

    const batchTs = Date.now();
    const batch = acceptedFiles.map((file, idx) => {
      const id = `shot-${batchTs}-${idx}-${Math.random().toString(36).slice(2, 6)}`;
      return {
        id,
        file,
        meta: {
          id,
          name: file.name || `Screenshot ${uploadedScreenshotsRef.current.length + idx + 1}`,
          previewUrl: URL.createObjectURL(file),
          status: 'pending' as const,
        },
      };
    });

    setUploadedScreenshots((prev) => [...prev, ...batch.map((b) => b.meta)]);
    setScanMethod('ai');
    setOcrProgress(0);
    setStage('scanning');
    setInputLoading(true);

    const normalizeKey = (title: string, artist: string) =>
      `${title.trim().toLowerCase()}::${artist.trim().toLowerCase()}`;

    const seenKeys = new Set<string>(
      editableTracksRef.current.map((t) => normalizeKey(t.title, t.artist))
    );
    let totalTracksAdded = 0;
    let totalCount = editableTracksRef.current.length;
    let rateLimitedHit = false;
    let anyScanError: string | null = null;
    const usedLabels = new Set<string>();

    const updateShot = (shotId: string, patch: Partial<UploadedScreenshot>) => {
      setUploadedScreenshots((prev) =>
        prev.map((shot) => (shot.id === shotId ? { ...shot, ...patch } : shot))
      );
    };

    const appendUniqueTracks = (
      shotId: string,
      prefix: string,
      incomingTracks: {
        title: string;
        artist: string;
        all_artists?: string[];
        duration?: string;
        duration_sec?: number | null;
      }[]
    ) => {
      const unique: EditableTrack[] = [];
      incomingTracks.forEach((t, idx) => {
        const key = normalizeKey(t.title, t.artist);
        if (!t.title.trim() || seenKeys.has(key)) return;
        seenKeys.add(key);
        const trackId = `${prefix}-${shotId}-${idx}`;
        trackSourceMapRef.current[trackId] = shotId;
        unique.push({
          id: trackId,
          title: t.title,
          artist: t.artist,
          all_artists: t.all_artists,
          duration: t.duration,
          duration_sec: t.duration_sec,
        });
      });

      if (unique.length > 0) {
        totalTracksAdded += unique.length;
        totalCount += unique.length;
        setEditableTracks((prev) => [...prev, ...unique]);
      }
      return unique.length;
    };

    try {
      for (let i = 0; i < batch.length; i += 1) {
        const entry = batch[i];
        updateShot(entry.id, { status: 'scanning', method: 'ai' });
        setScanMethod('ai');
        setOcrProgress(0);
        setScanStatusLabel(`Scanning screenshot ${i + 1} of ${batch.length}...`);

        try {
          const extracted = await previewScreenshotImage(entry.file);
          if (
            extracted.playlist_title &&
            (playlistNameRef.current === 'Crossfade Playlist' ||
              playlistNameRef.current === 'Wrapped / Recap Mix')
          ) {
            playlistNameRef.current = extracted.playlist_title;
            setPlaylistName(extracted.playlist_title);
          }

          appendUniqueTracks(entry.id, 'ai', extracted.tracks);
          const shotLabel = extracted.cached ? 'CACHED' : 'SCANNED';
          usedLabels.add(shotLabel);
          updateShot(entry.id, { status: 'done', method: 'ai', label: shotLabel });
        } catch (err) {
          if (err instanceof ApiHttpError && (err.status === 400 || err.status === 413)) {
            anyScanError = err.message;
            updateShot(entry.id, { status: 'error', label: 'Invalid' });
            continue;
          }

          if (err instanceof ApiHttpError && err.status === 429) {
            rateLimitedHit = true;
          }

          setScanMethod('ocr');
          updateShot(entry.id, { status: 'scanning', method: 'ocr' });
          try {
            const ocrResult = await extractTracksWithBrowserOcr(entry.file, setOcrProgress);
            if (
              ocrResult.playlistTitle &&
              (playlistNameRef.current === 'Crossfade Playlist' ||
                playlistNameRef.current === 'Wrapped / Recap Mix')
            ) {
              playlistNameRef.current = ocrResult.playlistTitle;
              setPlaylistName(ocrResult.playlistTitle);
            }

            appendUniqueTracks(entry.id, 'ocr', ocrResult.tracks);
            const ocrTag = err instanceof ApiHttpError && err.status === 429 ? 'TEXT (5/HR CAP)' : 'TEXT SCAN';
            usedLabels.add(ocrTag);
            updateShot(entry.id, { status: 'done', method: 'ocr', label: ocrTag });
          } catch (ocrErr) {
            anyScanError =
              ocrErr instanceof Error ? ocrErr.message : 'Failed to extract tracks from screenshot.';
            updateShot(entry.id, { status: 'error', label: 'Failed' });
          }
        }
      }

      if (anyScanError && totalTracksAdded === 0) {
        setInputError(anyScanError);
      } else if (truncatedNotice) {
        setInputError(truncatedNotice);
      }

      if (rateLimitedHit) {
        setScanStatusLabel('Hourly smart scan limit reached (5/hr) — used quick text scan instead');
      } else if (usedLabels.size > 0) {
        setScanStatusLabel(
          `Found ${totalCount} ${totalCount === 1 ? 'track' : 'tracks'} across ${uploadedScreenshotsRef.current.length} ${
            uploadedScreenshotsRef.current.length === 1 ? 'screenshot' : 'screenshots'
          }`
        );
      } else {
        setScanStatusLabel(null);
      }

      if (totalCount === 0) {
        if (!anyScanError && !truncatedNotice) {
          setInputError('No clear song lines were found. Add tracks manually or try clearer screenshots.');
        }
        setStage('idle');
      } else {
        setStage('ready_review');
      }
    } finally {
      setInputLoading(false);
    }
  }, []);

  // Support Cmd+V / Ctrl+V image paste directly in screenshot mode (up to 4 images)
  useEffect(() => {
    const handlePaste = (e: ClipboardEvent) => {
      if (inputMode !== 'screenshot' || stage === 'converting' || stage === 'scanning') return;
      const items = e.clipboardData?.items;
      if (!items) return;
      const pastedFiles: File[] = [];
      for (const item of Array.from(items)) {
        if (item.type.startsWith('image/')) {
          const file = item.getAsFile();
          if (file) {
            pastedFiles.push(file);
          }
        }
      }
      if (pastedFiles.length > 0) {
        handleImagesUpload(pastedFiles);
      }
    };
    window.addEventListener('paste', handlePaste);
    return () => window.removeEventListener('paste', handlePaste);
  }, [inputMode, stage, handleImagesUpload]);

  const switchMode = (mode: InputMode) => {
    if (stage === 'converting' || stage === 'scanning') return;
    stopTimer();
    closeStream();
    window.sessionStorage.removeItem(ACTIVE_JOB_STORAGE_KEY);
    uploadedScreenshotsRef.current.forEach((shot) => {
      URL.revokeObjectURL(shot.previewUrl);
    });
    trackSourceMapRef.current = {};
    setInputMode(mode);
    setSourceType(mode === 'link' ? 'spotify_link' : 'screenshot');
    setStage('idle');
    setInputError(null);
    setJobError(null);
    setExportError(null);
    setOpenSwapIndex(null);
    setEditableTracks([]);
    setResolvedTracks([]);
    setExportLinks([]);
    setConnectedPlaylistUrls(null);
    setUploadedScreenshots([]);
    setScanMethod(null);
    setScanStatusLabel(null);
    setOcrProgress(0);
    setCoverUrl(null);
    setJobId(null);
  };

  const handleRemoveScreenshot = (shotId: string) => {
    if (stage === 'scanning' || stage === 'converting') return;
    const target = uploadedScreenshotsRef.current.find((shot) => shot.id === shotId);
    if (target) {
      URL.revokeObjectURL(target.previewUrl);
    }

    const nextShots = uploadedScreenshotsRef.current.filter((shot) => shot.id !== shotId);
    setUploadedScreenshots(nextShots);

    const nextTracks = editableTracksRef.current.filter(
      (track) => trackSourceMapRef.current[track.id] !== shotId
    );
    Object.keys(trackSourceMapRef.current).forEach((trackId) => {
      if (trackSourceMapRef.current[trackId] === shotId) {
        delete trackSourceMapRef.current[trackId];
      }
    });
    setEditableTracks(nextTracks);

    if (nextShots.length === 0 && nextTracks.length === 0) {
      setStage('idle');
      setScanStatusLabel(null);
      setInputError(null);
    }
  };

  const handleClearScreenshots = () => {
    if (stage === 'scanning' || stage === 'converting') return;
    uploadedScreenshotsRef.current.forEach((shot) => {
      URL.revokeObjectURL(shot.previewUrl);
    });
    trackSourceMapRef.current = {};
    setUploadedScreenshots([]);
    setEditableTracks([]);
    setScanMethod(null);
    setScanStatusLabel(null);
    setInputError(null);
    setStage('idle');
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    if (files.length === 0) return;
    handleImagesUpload(files);
    e.target.value = '';
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    if (stage === 'scanning' || stage === 'converting') return;
    const files = Array.from(e.dataTransfer.files ?? []);
    if (files.length > 0) {
      handleImagesUpload(files);
    }
  };

  const handleReadSpotifyLink = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = urlInput.trim();
    if (trimmed.length < 8 || inputLoading) return;

    setInputLoading(true);
    setInputError(null);
    setJobError(null);
    setExportError(null);
    setConnectedPlaylistUrls(null);
    setSourceType('spotify_link');

    try {
      const data = await previewSpotifyLink(trimmed);
      setPlaylistName(data.title || 'Spotify Playlist');
      setCoverUrl(data.cover_url ?? null);
      setUrlInput(data.source_url);
      setEditableTracks(
        data.tracks.map((t, idx) => ({
          id: `sp-${Date.now()}-${idx}`,
          title: t.title,
          artist: t.artist,
          all_artists: t.all_artists,
          duration: t.duration,
          duration_sec: t.duration_sec,
        }))
      );
      setStage('ready_review');
    } catch (err) {
      setInputError(err instanceof Error ? err.message : 'Unable to read Spotify playlist.');
    } finally {
      setInputLoading(false);
    }
  };

  const handleEditTrack = (id: string, field: 'title' | 'artist', value: string) => {
    setEditableTracks((prev) =>
      prev.map((track) => (track.id === id ? { ...track, [field]: value } : track))
    );
  };

  const handleDeleteTrack = (id: string) => {
    setEditableTracks((prev) => prev.filter((track) => track.id !== id));
  };

  const handleAddManualTrack = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSongTitle.trim()) return;
    const custom: EditableTrack = {
      id: `manual-${Date.now()}`,
      title: newSongTitle.trim(),
      artist: newSongArtist.trim(),
      all_artists: newSongArtist.trim() ? [newSongArtist.trim()] : [],
      duration: '',
      duration_sec: null,
    };
    setEditableTracks((prev) => [...prev, custom]);
    setNewSongTitle('');
    setNewSongArtist('');
    if (stage === 'idle') {
      setStage('ready_review');
    }
  };

  const handleStartConversion = async () => {
    const validTracks = editableTracks.filter((t) => t.title.trim().length > 0);
    if (validTracks.length === 0 || startingJob) return;

    setStartingJob(true);
    setJobError(null);
    setExportError(null);
    setConnectedPlaylistUrls(null);
    setExportLinks([]);
    setOpenSwapIndex(null);

    try {
      const created = await startConversionJob({
        sourceType,
        url: sourceType === 'spotify_link' ? urlInput.trim() : undefined,
        playlistName: playlistName.trim() || 'Crossfade Playlist',
        coverUrl,
        tracks: validTracks,
      });
      window.sessionStorage.setItem(ACTIVE_JOB_STORAGE_KEY, created.job_id);
      setJobId(created.job_id);
      setPlaylistName(created.playlist_name);
      setResolvedTracks([]);
      setTotalTracks(created.total_tracks);
      setMatchedCount(0);
      setElapsedSeconds(0);
      setCurrentTrack({ title: 'Initializing...', artist: 'Preparing YouTube search' });
      setStage('converting');
      startTimer();
      attachStream(created.job_id);
    } catch (err) {
      setInputError(err instanceof Error ? err.message : 'Could not start conversion job.');
    } finally {
      setStartingJob(false);
    }
  };

  const handleResumeJob = async () => {
    if (!jobId) return;
    setJobError(null);
    try {
      await resumeConversionJob(jobId);
      startTimer();
      attachStream(jobId);
    } catch (err) {
      setJobError(err instanceof Error ? err.message : 'Unable to resume conversion.');
    }
  };

  const handleReset = () => {
    stopTimer();
    closeStream();
    window.sessionStorage.removeItem(ACTIVE_JOB_STORAGE_KEY);
    uploadedScreenshotsRef.current.forEach((shot) => {
      URL.revokeObjectURL(shot.previewUrl);
    });
    trackSourceMapRef.current = {};
    setStage('idle');
    setJobId(null);
    setMatchedCount(0);
    setTotalTracks(0);
    setElapsedSeconds(0);
    setCurrentTrack(null);
    setUploadedScreenshots([]);
    setScanMethod(null);
    setScanStatusLabel(null);
    setOcrProgress(0);
    setCoverUrl(null);
    setEditableTracks([]);
    setResolvedTracks([]);
    setExportLinks([]);
    setConnectedPlaylistUrls(null);
    setInputError(null);
    setJobError(null);
    setExportError(null);
    setOpenSwapIndex(null);
  };

  const handleSwapCandidate = async (trackIndex: number, candidateId: string) => {
    if (!jobId) return;
    setSwappingIndex(trackIndex);
    setExportError(null);
    try {
      const updated = await swapTrackMatch(jobId, trackIndex, candidateId);
      setResolvedTracks((prev) =>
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
      setOpenSwapIndex(null);
      onJobUpdated();
    } catch (err) {
      setExportError(err instanceof Error ? err.message : 'Failed to swap match.');
    } finally {
      setSwappingIndex(null);
    }
  };

  const handleSaveToYouTube = async () => {
    if (!jobId || exporting) return;
    setExporting(true);
    setExportError(null);
    try {
      const res = await exportConversionJob(jobId, 'connected', playlistName, false);
      setConnectedPlaylistUrls({
        ytMusicUrl: res.yt_music_url || res.playlist_url || '',
        youtubeUrl: res.youtube_url || res.playlist_url || '',
      });
      onJobUpdated();
    } catch (err) {
      setExportError(err instanceof Error ? err.message : 'Failed to save playlist to YouTube.');
    } finally {
      setExporting(false);
    }
  };

  const handleCopy = (part: number, url: string) => {
    navigator.clipboard?.writeText(url);
    setCopiedPart(part);
    window.setTimeout(() => setCopiedPart(null), 1800);
  };

  const progressRatio = totalTracks > 0 ? Math.min(1, matchedCount / totalTracks) : 0;
  const ringRadius = 114;
  const circumference = 2 * Math.PI * ringRadius;
  const dashOffset = circumference * (1 - progressRatio);

  const formattedTime = useMemo(() => {
    const mins = Math.floor(elapsedSeconds / 60)
      .toString()
      .padStart(2, '0');
    const secs = (elapsedSeconds % 60).toString().padStart(2, '0');
    return `${mins}:${secs}`;
  }, [elapsedSeconds]);

  const flaggedTracks = useMemo(
    () => resolvedTracks.filter((t) => t.needs_review),
    [resolvedTracks]
  );
  const failedTracksCount = useMemo(
    () => resolvedTracks.filter((t) => t.status === 'failed').length,
    [resolvedTracks]
  );
  const autoMatchedCount = useMemo(
    () => resolvedTracks.filter((t) => t.status === 'matched').length,
    [resolvedTracks]
  );

  return (
    <section className="max-w-7xl w-full mx-auto px-4 sm:px-6 py-8 sm:py-12">
      {/* Studio Top Bar */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-6 mb-8 border-b-[1.5px] border-pitch dark:border-hairline">
        <div>
          <span className="font-mono text-xs uppercase tracking-widest text-signal dark:text-volt">
            02 // WORKSPACE
          </span>
          <h1 className="font-display font-extrabold text-3xl sm:text-5xl uppercase tracking-tight mt-1">
            Converter Studio
          </h1>
        </div>

        {/* Mode Switcher */}
        <div className="grid grid-cols-2 border-[1.5px] border-pitch dark:border-hairline bg-white dark:bg-slatecard p-1 w-full md:w-auto">
          <button
            type="button"
            onClick={() => switchMode('link')}
            className={`px-5 py-2.5 font-mono text-xs uppercase tracking-wider flex items-center justify-center gap-2 transition-colors ${
              inputMode === 'link'
                ? 'bg-pitch text-newsprint dark:bg-volt dark:text-pitch font-bold'
                : 'text-zinc-600 dark:text-zinc-400 hover:text-pitch dark:hover:text-white'
            }`}
          >
            <Link2 className="w-3.5 h-3.5" />
            <span>Spotify Link</span>
          </button>
          <button
            type="button"
            onClick={() => switchMode('screenshot')}
            className={`px-5 py-2.5 font-mono text-xs uppercase tracking-wider flex items-center justify-center gap-2 transition-colors ${
              inputMode === 'screenshot'
                ? 'bg-pitch text-newsprint dark:bg-volt dark:text-pitch font-bold'
                : 'text-zinc-600 dark:text-zinc-400 hover:text-pitch dark:hover:text-white'
            }`}
          >
            <Camera className="w-3.5 h-3.5" />
            <span>Screenshot</span>
          </button>
        </div>
      </div>

      {/* Split-Pane Studio Layout */}
      <div className="grid lg:grid-cols-12 gap-6 items-start min-w-0">
        {/* LEFT RAIL: INPUT & EDITABLE MANIFEST */}
        <div className="lg:col-span-5 min-w-0 border-[1.5px] border-pitch dark:border-hairline bg-white dark:bg-slatecard">
          <div className="px-5 py-3.5 border-b-[1.5px] border-pitch dark:border-hairline flex items-center justify-between font-mono text-[11px] uppercase tracking-widest text-zinc-500">
            <span>{inputMode === 'link' ? 'INPUT // SPOTIFY LINK' : 'INPUT // SCREENSHOTS (MAX 4)'}</span>
            <span className="text-signal dark:text-volt">YT MUSIC OUT</span>
          </div>

          <div className="p-5 sm:p-6 space-y-6">
            {/* LINK MODE INPUT */}
            {inputMode === 'link' && (
              <form onSubmit={handleReadSpotifyLink} className="space-y-3">
                <label className="block font-mono text-xs uppercase tracking-wider text-zinc-600 dark:text-zinc-400">
                  Public Spotify Playlist URL
                </label>
                <div className="relative">
                  <input
                    type="url"
                    value={urlInput}
                    onChange={(e) => setUrlInput(e.target.value)}
                    placeholder="https://open.spotify.com/playlist/..."
                    className="w-full px-4 py-3.5 pr-10 border-[1.5px] border-pitch dark:border-hairline bg-newsprint dark:bg-pitch text-sm font-mono focus:outline-none focus:border-signal dark:focus:border-volt"
                  />
                  {urlInput && (
                    <button
                      type="button"
                      onClick={() => {
                        setUrlInput('');
                        setInputError(null);
                      }}
                      aria-label="Clear URL"
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-pitch dark:hover:text-white"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>
                <button
                  type="submit"
                  disabled={urlInput.trim().length < 8 || inputLoading || stage === 'converting'}
                  className="w-full py-3 bg-pitch dark:bg-volt text-newsprint dark:text-pitch font-mono text-xs uppercase font-bold disabled:opacity-40 hover:opacity-90 transition-opacity flex items-center justify-center gap-2"
                >
                  {inputLoading ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Reading Playlist Tracks...</span>
                    </>
                  ) : (
                    <span>Read Playlist Tracks</span>
                  )}
                </button>
              </form>
            )}

            {/* SCREENSHOT MODE INPUT */}
            {inputMode === 'screenshot' && (
              <div className="space-y-4">
                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  accept="image/png,image/jpeg,image/webp"
                  onChange={handleFileChange}
                  className="hidden"
                />

                <div className="flex items-center justify-between gap-2 font-mono text-[11px] uppercase tracking-wider text-zinc-500">
                  <span>
                    {uploadedScreenshots.length} / {MAX_SCREENSHOT_FILES} SCREENSHOTS
                  </span>
                  {uploadedScreenshots.length > 0 && stage !== 'scanning' && stage !== 'converting' && (
                    <button
                      type="button"
                      onClick={handleClearScreenshots}
                      className="text-signal dark:text-volt hover:underline"
                    >
                      Clear all
                    </button>
                  )}
                </div>

                <div
                  onClick={() => {
                    if (
                      stage !== 'scanning' &&
                      stage !== 'converting' &&
                      uploadedScreenshots.length < MAX_SCREENSHOT_FILES
                    ) {
                      fileInputRef.current?.click();
                    }
                  }}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setIsDragging(true);
                  }}
                  onDragLeave={() => setIsDragging(false)}
                  onDrop={handleDrop}
                  className={`relative border-2 border-dashed p-4 sm:p-5 text-center transition-colors overflow-hidden ${
                    uploadedScreenshots.length < MAX_SCREENSHOT_FILES &&
                    stage !== 'scanning' &&
                    stage !== 'converting'
                      ? 'cursor-pointer'
                      : ''
                  } ${
                    isDragging
                      ? 'border-signal dark:border-volt bg-signal/5 dark:bg-volt/5'
                      : 'border-pitch/50 dark:border-zinc-700 hover:border-signal dark:hover:border-volt bg-newsprint/60 dark:bg-pitch'
                  }`}
                >
                  {uploadedScreenshots.length > 0 ? (
                    <div className="space-y-3">
                      <div className="grid grid-cols-2 gap-2.5">
                        {uploadedScreenshots.map((shot) => (
                          <div
                            key={shot.id}
                            onClick={(e) => e.stopPropagation()}
                            className="relative group border border-pitch/25 dark:border-hairline bg-white dark:bg-slatecard overflow-hidden"
                          >
                            <img
                              src={shot.previewUrl}
                              alt={shot.name}
                              className="w-full h-28 object-cover"
                            />
                            {shot.status === 'scanning' && (
                              <div className="absolute inset-0 bg-pitch/75 flex items-center justify-center px-2">
                                <div className="absolute left-0 right-0 h-1 bg-volt shadow-[0_0_20px_#D4FF00] animate-scanline" />
                                <span className="font-mono text-[10px] uppercase font-bold text-volt bg-pitch px-2 py-0.5">
                                  {shot.method === 'ocr' || scanMethod === 'ocr'
                                    ? `TEXT SCAN${ocrProgress > 0 ? ` ${ocrProgress}%` : '...'}`
                                    : 'SCANNING...'}
                                </span>
                              </div>
                            )}
                            {shot.status !== 'scanning' && shot.label && (
                              <span
                                className={`absolute bottom-1.5 left-1.5 px-1.5 py-0.5 font-mono text-[9px] uppercase font-bold ${
                                  shot.status === 'error'
                                    ? 'bg-signal text-white'
                                    : 'bg-pitch/90 text-volt'
                                }`}
                              >
                                {shot.label}
                              </span>
                            )}
                            {stage !== 'scanning' && stage !== 'converting' && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleRemoveScreenshot(shot.id);
                                }}
                                aria-label={`Remove ${shot.name}`}
                                className="absolute top-1.5 right-1.5 p-1 bg-pitch/85 text-white hover:bg-signal transition-colors"
                              >
                                <X className="w-3 h-3" />
                              </button>
                            )}
                          </div>
                        ))}
                      </div>

                      {uploadedScreenshots.length < MAX_SCREENSHOT_FILES &&
                        stage !== 'scanning' &&
                        stage !== 'converting' && (
                          <div className="pt-2 border-t border-dashed border-pitch/25 dark:border-zinc-700 flex items-center justify-center gap-2 font-mono text-[11px] uppercase text-signal dark:text-volt">
                            <Plus className="w-3.5 h-3.5" />
                            <span>
                              Add more screenshots ({MAX_SCREENSHOT_FILES - uploadedScreenshots.length}{' '}
                              left) or paste Cmd+V
                            </span>
                          </div>
                        )}
                    </div>
                  ) : (
                    <div className="py-5 space-y-2.5">
                      <Upload className="w-7 h-7 mx-auto text-signal dark:text-volt" />
                      <p className="font-display font-bold text-base uppercase">
                        Drop up to 4 Screenshots or Press Cmd+V
                      </p>
                      <p className="font-mono text-[11px] text-zinc-500">
                        PNG, JPG, WEBP (max 5 MB each) · Up to 4 screenshots per playlist (5 smart scans/hr)
                      </p>
                    </div>
                  )}
                </div>

                {scanStatusLabel && (
                  <div className="flex items-center justify-between gap-2 px-3 py-2 border border-pitch/20 dark:border-hairline bg-newsprint/50 dark:bg-pitch font-mono text-[11px] text-zinc-500">
                    <span className="inline-flex items-center gap-1.5 text-pitch dark:text-volt">
                      <Sparkles className="w-3.5 h-3.5 shrink-0" />
                      {scanStatusLabel}
                    </span>
                  </div>
                )}
              </div>
            )}

            {inputError && (
              <div className="flex items-start gap-2.5 p-3 border-[1.5px] border-signal bg-signal/10 font-mono text-xs text-signal">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{inputError}</span>
              </div>
            )}

            {/* EDITABLE EXTRACTED TRACKLIST */}
            {(stage === 'ready_review' || stage === 'done' || editableTracks.length > 0) &&
              stage !== 'converting' && (
                <div className="pt-5 border-t-[1.5px] border-pitch dark:border-hairline space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 flex-1 min-w-0">
                      {coverUrl && (
                        <img
                          src={coverUrl}
                          alt={playlistName}
                          className="w-9 h-9 object-cover border border-pitch/20 dark:border-hairline shrink-0"
                        />
                      )}
                      <input
                        type="text"
                        value={playlistName}
                        onChange={(e) => setPlaylistName(e.target.value)}
                        className="font-display font-bold text-lg bg-transparent border-b border-dashed border-pitch/40 dark:border-zinc-700 focus:outline-none focus:border-signal dark:focus:border-volt w-full min-w-0"
                        aria-label="Playlist name"
                      />
                    </div>
                    <span className="font-mono text-xs px-2 py-0.5 bg-pitch text-newsprint dark:bg-volt dark:text-pitch font-bold shrink-0">
                      {editableTracks.length} {editableTracks.length === 1 ? 'TRACK' : 'TRACKS'}
                    </span>
                  </div>

                  {editableTracks.length > 0 && (
                    <div className="max-h-60 overflow-y-auto divide-y divide-pitch/15 dark:divide-hairline border border-pitch/20 dark:border-hairline bg-newsprint/50 dark:bg-pitch">
                      {editableTracks.map((track, idx) => (
                        <div key={track.id} className="p-2.5 flex items-center gap-2 text-xs">
                          <span className="font-mono text-[10px] text-zinc-400 w-5 shrink-0">
                            {(idx + 1).toString().padStart(2, '0')}
                          </span>
                          <div className="flex-1 grid grid-cols-2 gap-1.5 min-w-0">
                            <input
                              type="text"
                              value={track.title}
                              onChange={(e) => handleEditTrack(track.id, 'title', e.target.value)}
                              className="bg-transparent font-medium truncate focus:outline-none focus:underline"
                              aria-label="Track title"
                            />
                            <input
                              type="text"
                              value={track.artist}
                              onChange={(e) => handleEditTrack(track.id, 'artist', e.target.value)}
                              placeholder="Artist"
                              className="bg-transparent text-zinc-500 dark:text-zinc-400 truncate focus:outline-none focus:underline"
                              aria-label="Artist name"
                            />
                          </div>
                          <button
                            type="button"
                            onClick={() => handleDeleteTrack(track.id)}
                            className="p-1 text-zinc-400 hover:text-signal"
                            title="Remove track"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Add missing track inline */}
                  <form onSubmit={handleAddManualTrack} className="flex gap-1.5">
                    <input
                      type="text"
                      value={newSongTitle}
                      onChange={(e) => setNewSongTitle(e.target.value)}
                      placeholder="Add title..."
                      className="w-1/2 px-2.5 py-2 border border-pitch/30 dark:border-hairline bg-newsprint dark:bg-pitch text-xs font-mono focus:outline-none"
                    />
                    <input
                      type="text"
                      value={newSongArtist}
                      onChange={(e) => setNewSongArtist(e.target.value)}
                      placeholder="Artist..."
                      className="w-1/2 px-2.5 py-2 border border-pitch/30 dark:border-hairline bg-newsprint dark:bg-pitch text-xs font-mono focus:outline-none"
                    />
                    <button
                      type="submit"
                      className="px-3 border border-pitch dark:border-hairline bg-pitch/5 dark:bg-white/5 hover:bg-pitch hover:text-newsprint dark:hover:bg-volt dark:hover:text-pitch transition-colors"
                      title="Add song"
                    >
                      <Plus className="w-4 h-4" />
                    </button>
                  </form>

                  {stage === 'ready_review' && editableTracks.length > 0 && (
                    <button
                      type="button"
                      onClick={handleStartConversion}
                      disabled={startingJob}
                      className="w-full py-4 bg-pitch dark:bg-volt text-newsprint dark:text-pitch font-mono text-xs uppercase font-bold tracking-wider flex items-center justify-center gap-2 hover:opacity-90 disabled:opacity-50"
                    >
                      {startingJob ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          <span>Starting Conversion...</span>
                        </>
                      ) : (
                        <>
                          <span>
                            Convert {editableTracks.length} {editableTracks.length === 1 ? 'Track' : 'Tracks'} to
                            YouTube Music
                          </span>
                          <ArrowRight className="w-4 h-4" />
                        </>
                      )}
                    </button>
                  )}
                </div>
              )}

            {/* Allow manual track entry directly in Screenshot mode when idle */}
            {inputMode === 'screenshot' && stage === 'idle' && editableTracks.length === 0 && (
              <div className="pt-4 border-t border-pitch/15 dark:border-hairline space-y-2">
                <p className="font-mono text-[10px] uppercase tracking-wider text-zinc-500">
                  Or type tracks manually:
                </p>
                <form onSubmit={handleAddManualTrack} className="flex gap-1.5">
                  <input
                    type="text"
                    value={newSongTitle}
                    onChange={(e) => setNewSongTitle(e.target.value)}
                    placeholder="Song title..."
                    className="w-1/2 px-2.5 py-2 border border-pitch/30 dark:border-hairline bg-newsprint dark:bg-pitch text-xs font-mono focus:outline-none"
                  />
                  <input
                    type="text"
                    value={newSongArtist}
                    onChange={(e) => setNewSongArtist(e.target.value)}
                    placeholder="Artist..."
                    className="w-1/2 px-2.5 py-2 border border-pitch/30 dark:border-hairline bg-newsprint dark:bg-pitch text-xs font-mono focus:outline-none"
                  />
                  <button
                    type="submit"
                    className="px-3 border border-pitch dark:border-hairline bg-pitch/5 dark:bg-white/5 hover:bg-pitch hover:text-newsprint dark:hover:bg-volt dark:hover:text-pitch transition-colors"
                    title="Add song"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                </form>
              </div>
            )}
          </div>
        </div>

        {/* RIGHT STAGE: LIVE MONITOR / RING / RESULTS */}
        <div className="lg:col-span-7 min-w-0 border-[1.5px] border-pitch dark:border-hairline bg-white dark:bg-slatecard min-h-[540px] flex flex-col">
          <div className="px-5 py-3.5 border-b-[1.5px] border-pitch dark:border-hairline flex items-center justify-between font-mono text-[11px] uppercase tracking-widest">
            <div className="flex items-center gap-2">
              <span
                className={`w-2 h-2 ${
                  stage === 'converting'
                    ? 'bg-signal dark:bg-volt animate-ping'
                    : stage === 'done'
                    ? 'bg-emerald-500'
                    : 'bg-zinc-400'
                }`}
              />
              <span>
                {stage === 'idle' && 'MONITOR // STANDBY'}
                {stage === 'scanning' && 'MONITOR // READING SCREENSHOT'}
                {stage === 'ready_review' && 'MONITOR // READY TO CONVERT'}
                {stage === 'converting' && 'MONITOR // MATCHING TRACKS'}
                {stage === 'done' && 'MONITOR // PLAYLIST READY'}
              </span>
            </div>
            <span className="text-zinc-500">{isConnected ? 'YT MUSIC SYNC' : 'YT MUSIC GUEST'}</span>
          </div>

          <div className="flex-1 p-6 sm:p-10 flex flex-col justify-center">
            {/* IDLE / READY STANDBY */}
            {(stage === 'idle' || stage === 'scanning' || stage === 'ready_review') && (
              <div className="text-center max-w-md mx-auto space-y-5">
                <div className="w-48 h-48 mx-auto rounded-full border-[1.5px] border-dashed border-pitch/40 dark:border-zinc-700 flex flex-col items-center justify-center p-6">
                  <span className="font-mono text-[10px] uppercase tracking-widest text-zinc-500">
                    {stage === 'ready_review' ? 'MANIFEST LOADED' : 'AWAITING INPUT'}
                  </span>
                  <span className="font-mono text-3xl font-bold mt-1 tabular-nums">
                    {stage === 'ready_review'
                      ? `00/${editableTracks.length.toString().padStart(2, '0')}`
                      : '00/00'}
                  </span>
                  <span className="font-mono text-[10px] uppercase text-signal dark:text-volt mt-2">
                    {stage === 'scanning'
                      ? 'READING PIXELS...'
                      : stage === 'ready_review'
                      ? 'CLICK CONVERT →'
                      : 'SELECT LEFT DECK'}
                  </span>
                </div>
                <p className="text-sm text-zinc-600 dark:text-zinc-400">
                  {stage === 'ready_review'
                    ? 'Review or edit any track names on the left, then start converting to YouTube Music.'
                    : 'Paste a public Spotify playlist link or drop up to 4 Wrapped screenshots on the left to build your playlist.'}
                </p>
              </div>
            )}

            {/* CONVERTING: LARGE CIRCULAR PROGRESS RING */}
            {stage === 'converting' && (
              <div className="flex flex-col items-center text-center">
                <div className="relative w-[272px] h-[272px] flex items-center justify-center">
                  <svg className="w-full h-full -rotate-90" viewBox="0 0 260 260">
                    <circle
                      cx="130"
                      cy="130"
                      r={ringRadius}
                      fill="none"
                      stroke="currentColor"
                      className="text-pitch/15 dark:text-zinc-800"
                      strokeWidth="9"
                    />
                    <circle
                      cx="130"
                      cy="130"
                      r={ringRadius}
                      fill="none"
                      stroke="currentColor"
                      className="text-signal dark:text-volt transition-all duration-500 ease-out"
                      strokeWidth="9"
                      strokeLinecap="butt"
                      strokeDasharray={circumference}
                      strokeDashoffset={dashOffset}
                    />
                  </svg>

                  <div className="absolute inset-8 flex flex-col items-center justify-center px-3">
                    <span className="font-mono text-[11px] uppercase tracking-widest text-zinc-500">
                      {formattedTime}
                    </span>
                    <div className="font-mono text-4xl font-bold tracking-tight tabular-nums mt-0.5">
                      {matchedCount.toString().padStart(2, '0')}
                      <span className="text-zinc-400 dark:text-zinc-600 text-2xl">
                        /{totalTracks.toString().padStart(2, '0')}
                      </span>
                    </div>
                    <p className="font-display font-bold text-sm truncate w-full mt-2.5">
                      {currentTrack?.title ?? 'Starting...'}
                    </p>
                    <p className="font-mono text-[11px] text-zinc-500 truncate w-full">
                      {currentTrack?.artist ?? 'Scoring candidates'}
                    </p>
                  </div>
                </div>

                {jobError && (
                  <div className="w-full max-w-md mt-5 p-3.5 border-[1.5px] border-signal bg-signal/10 text-left font-mono text-xs text-signal space-y-2.5">
                    <div className="flex items-start gap-2">
                      <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>{jobError}</span>
                    </div>
                    <button
                      type="button"
                      onClick={handleResumeJob}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-pitch dark:bg-volt text-newsprint dark:text-pitch font-bold uppercase"
                    >
                      <RefreshCw className="w-3 h-3" />
                      Resume Conversion
                    </button>
                  </div>
                )}

                {/* Live Match Stream Log */}
                <div className="w-full max-w-md mt-7 space-y-1.5 text-left">
                  {resolvedTracks.slice(-3).map((track) => (
                    <div
                      key={track.track_index}
                      className="flex items-center justify-between px-3.5 py-2 border border-pitch/20 dark:border-hairline bg-newsprint/70 dark:bg-pitch font-mono text-xs"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        {track.status === 'failed' ? (
                          <X className="w-3.5 h-3.5 text-signal shrink-0" />
                        ) : track.needs_review ? (
                          <AlertTriangle className="w-3.5 h-3.5 text-signal shrink-0" />
                        ) : (
                          <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-volt shrink-0" />
                        )}
                        <span className="truncate">
                          {track.artist ? `${track.artist} — ` : ''}
                          {track.title}
                        </span>
                      </div>
                      <span className="text-[11px] text-zinc-500 ml-2 shrink-0">
                        {track.status === 'failed'
                          ? 'NO MATCH'
                          : `${Math.round((track.confidence ?? 0) * 100)}%`}
                      </span>
                    </div>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={handleReset}
                  className="mt-5 font-mono text-xs uppercase text-zinc-500 hover:text-pitch dark:hover:text-white"
                >
                  Cancel Run
                </button>
              </div>
            )}

            {/* DONE STATE: RESULTS + REVIEW SWAPS */}
            {stage === 'done' && (
              <div className="space-y-6">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-pitch/20 dark:border-hairline">
                  <div className="flex items-center gap-3.5">
                    <div
                      className={`w-12 h-12 flex items-center justify-center shrink-0 ${
                        autoMatchedCount === 0 && flaggedTracks.length === 0
                          ? 'bg-signal text-white'
                          : 'bg-pitch dark:bg-volt text-newsprint dark:text-pitch'
                      }`}
                    >
                      {autoMatchedCount === 0 && flaggedTracks.length === 0 ? (
                        <AlertTriangle className="w-6 h-6" />
                      ) : (
                        <CheckCircle2 className="w-6 h-6" />
                      )}
                    </div>
                    <div>
                      <h2 className="font-display font-bold text-2xl uppercase">{playlistName}</h2>
                      <p className="font-mono text-xs text-zinc-500">
                        {autoMatchedCount} AUTO-MATCHED · {flaggedTracks.length} FLAGGED
                        {failedTracksCount > 0 ? ` · ${failedTracksCount} UNMATCHED` : ''}
                        {elapsedSeconds > 0 ? ` · ${formattedTime}` : ''}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleReset}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 border-[1.5px] border-pitch dark:border-hairline font-mono text-xs uppercase hover:bg-pitch hover:text-newsprint dark:hover:bg-volt dark:hover:text-pitch transition-colors self-start"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    New Run
                  </button>
                </div>

                {exportError && (
                  <div className="flex items-start gap-2.5 p-3 border-[1.5px] border-signal bg-signal/10 font-mono text-xs text-signal">
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{exportError}</span>
                  </div>
                )}

                {/* Connected Google Library Save Card */}
                {isConnected && (
                  <div className="p-5 border-[1.5px] border-pitch dark:border-volt bg-newsprint dark:bg-pitch flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div>
                      <span className="font-mono text-[10px] uppercase tracking-widest text-signal dark:text-volt font-bold">
                        {connectedPlaylistUrls
                          ? 'SAVED TO YOUR YOUTUBE MUSIC LIBRARY'
                          : 'CONNECTED GOOGLE ACCOUNT'}
                      </span>
                      <p className="text-sm font-medium mt-1">
                        {connectedPlaylistUrls
                          ? 'Playlist saved to your YouTube Music library.'
                          : 'Review any flagged tracks below, then save directly to your YouTube Music library.'}
                      </p>
                    </div>

                    {connectedPlaylistUrls ? (
                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleCopy(0, connectedPlaylistUrls.ytMusicUrl)}
                          className="px-3.5 py-2.5 border-[1.5px] border-pitch/40 dark:border-hairline font-mono text-xs uppercase inline-flex items-center gap-1.5 hover:border-pitch dark:hover:border-volt"
                        >
                          {copiedPart === 0 ? (
                            <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-volt" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                          {copiedPart === 0 ? 'Copied' : 'Copy Link'}
                        </button>
                        <a
                          href={connectedPlaylistUrls.ytMusicUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="px-4 py-2.5 bg-pitch dark:bg-volt text-newsprint dark:text-pitch font-mono text-xs uppercase font-bold inline-flex items-center gap-1.5 hover:opacity-90"
                        >
                          Open in YT Music <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={handleSaveToYouTube}
                        disabled={exporting || resolvedTracks.every((t) => !t.matched_id)}
                        className="px-5 py-3 bg-pitch dark:bg-volt text-newsprint dark:text-pitch font-mono text-xs uppercase font-bold inline-flex items-center gap-2 shrink-0 hover:opacity-90 disabled:opacity-50"
                      >
                        {exporting ? (
                          <>
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            Saving...
                          </>
                        ) : (
                          <>
                            Save to YT Music <ArrowRight className="w-3.5 h-3.5" />
                          </>
                        )}
                      </button>
                    )}
                  </div>
                )}

                {/* Guest Instant-Play Links (YouTube Music, chunked at 50) */}
                {exportLinks.length > 0 && (
                  <div className="space-y-3">
                    <div className="p-5 border-[1.5px] border-pitch dark:border-hairline bg-newsprint dark:bg-pitch space-y-3">
                      <div>
                        <span className="font-mono text-[10px] uppercase tracking-widest px-2 py-0.5 bg-signal text-white dark:bg-volt dark:text-pitch font-bold">
                          YOUTUBE MUSIC {exportLinks.length > 1 ? `(${exportLinks.length} PARTS)` : 'PLAYLIST'}
                        </span>
                        <p className="font-display font-bold text-base mt-2">{playlistName}</p>
                      </div>

                      <div className="space-y-2">
                        {exportLinks.map((link) => {
                          const ytMusicUrl = link.yt_music_url || link.url;
                          return (
                            <div
                              key={link.part}
                              className="p-3 border border-pitch/20 dark:border-hairline bg-white dark:bg-slatecard flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                            >
                              <span className="font-mono text-xs text-zinc-600 dark:text-zinc-300">
                                {exportLinks.length > 1 ? `PART ${link.part} · ` : ''}
                                {link.track_count} {link.track_count === 1 ? 'TRACK' : 'TRACKS'}
                              </span>
                              <div className="flex flex-wrap items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => handleCopy(link.part, ytMusicUrl)}
                                  className="px-3 py-2 border-[1.5px] border-pitch/40 dark:border-hairline font-mono text-[11px] uppercase inline-flex items-center gap-1.5 hover:border-pitch dark:hover:border-volt"
                                >
                                  {copiedPart === link.part ? (
                                    <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-volt" />
                                  ) : (
                                    <Copy className="w-3.5 h-3.5" />
                                  )}
                                  {copiedPart === link.part ? 'Copied' : 'Copy Link'}
                                </button>
                                <a
                                  href={ytMusicUrl}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="px-4 py-2 bg-pitch dark:bg-volt text-newsprint dark:text-pitch font-mono text-[11px] uppercase font-bold inline-flex items-center gap-1.5 hover:opacity-90"
                                >
                                  Open in YT Music <ExternalLink className="w-3.5 h-3.5" />
                                </a>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    {!isConnected && (
                      <div className="px-4 py-3 border border-dashed border-pitch/40 dark:border-zinc-700 flex flex-col sm:flex-row sm:items-center justify-between gap-2 font-mono text-xs">
                        <span className="text-zinc-600 dark:text-zinc-400">
                          Want this saved permanently in your YouTube Music library instead of a guest queue?
                        </span>
                        <button
                          type="button"
                          onClick={() => onOpenConnectModal()}
                          className="font-bold text-signal dark:text-volt underline underline-offset-4 shrink-0 text-left"
                        >
                          Connect Google →
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {/* Flagged Tracks Inline Swap */}
                {flaggedTracks.length > 0 && (
                  <div className="space-y-2.5">
                    <div className="flex items-center gap-2 font-mono text-xs uppercase tracking-wider text-signal dark:text-volt">
                      <SlidersHorizontal className="w-3.5 h-3.5" />
                      <span>Review Ambiguous Matches ({flaggedTracks.length})</span>
                    </div>

                    {flaggedTracks.map((track) => (
                      <div
                        key={track.track_index}
                        className="p-4 border-[1.5px] border-signal/60 dark:border-volt/40 bg-signal/5 dark:bg-volt/5"
                      >
                        <div className="flex items-center justify-between gap-3">
                          <div>
                            <p className="font-display font-bold text-sm">
                              {track.artist ? `${track.artist} — ` : ''}
                              {track.title}
                            </p>
                            <p className="font-mono text-[11px] text-zinc-500 mt-0.5">
                              Low confidence ({Math.round((track.confidence ?? 0) * 100)}%). Pick your preferred
                              YouTube version:
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              setOpenSwapIndex(
                                openSwapIndex === track.track_index ? null : track.track_index
                              )
                            }
                            className="px-3 py-1.5 bg-pitch dark:bg-slatecard text-newsprint dark:text-volt border border-pitch dark:border-volt font-mono text-[11px] uppercase shrink-0"
                          >
                            {openSwapIndex === track.track_index ? 'Close' : 'Swap'}
                          </button>
                        </div>

                        {openSwapIndex === track.track_index && track.candidates.length > 0 && (
                          <div className="mt-3 pt-3 border-t border-pitch/15 dark:border-hairline space-y-2">
                            {track.candidates.map((cand) => (
                              <button
                                key={cand.id}
                                type="button"
                                disabled={swappingIndex === track.track_index}
                                onClick={() => handleSwapCandidate(track.track_index, cand.id)}
                                className="w-full p-2.5 border border-pitch/20 dark:border-hairline bg-white dark:bg-pitch hover:border-signal dark:hover:border-volt flex items-center justify-between text-left transition-colors disabled:opacity-50"
                              >
                                <div className="min-w-0 pr-3">
                                  <p className="text-xs font-semibold truncate">{cand.title}</p>
                                  <p className="font-mono text-[10px] text-zinc-500">
                                    {cand.channel}
                                    {cand.duration ? ` · ${cand.duration}` : ''}
                                  </p>
                                </div>
                                <span className="font-mono text-xs font-bold text-signal dark:text-volt shrink-0">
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
    </section>
  );
};
