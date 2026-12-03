import React, { useMemo, useState } from 'react';
import { ArrowUpRight, Camera, Check, Copy, ExternalLink, Link2, Search } from 'lucide-react';
import type { InputMode, JobDetailResponse, SourceType } from '../types/crossfade';

interface ArchivePageProps {
  jobs: JobDetailResponse[];
  onStartNew: (mode: InputMode) => void;
  onOpenJobInStudio: (jobId: string) => void;
}

function formatCreatedAt(iso?: string | null): string {
  if (!iso) return 'Saved';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export const ArchivePage: React.FC<ArchivePageProps> = ({
  jobs,
  onStartNew,
  onOpenJobInStudio,
}) => {
  const [filter, setFilter] = useState<'all' | SourceType>('all');
  const [query, setQuery] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const filtered = useMemo(() => {
    return jobs.filter((item) => {
      if (filter !== 'all' && item.source_type !== filter) return false;
      if (query.trim()) {
        const q = query.toLowerCase();
        return (
          item.playlist_name.toLowerCase().includes(q) ||
          item.tracks.some(
            (t) => t.title.toLowerCase().includes(q) || t.artist.toLowerCase().includes(q)
          )
        );
      }
      return true;
    });
  }, [jobs, filter, query]);

  const handleCopy = (id: string, url: string) => {
    navigator.clipboard?.writeText(url);
    setCopiedId(id);
    window.setTimeout(() => setCopiedId(null), 1800);
  };

  return (
    <section className="max-w-7xl w-full mx-auto px-4 sm:px-6 py-8 sm:py-12 space-y-8">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-6 border-b-[1.5px] border-pitch dark:border-hairline">
        <div>
          <span className="font-mono text-xs uppercase tracking-widest text-signal dark:text-volt">
            03 // SQLITE HISTORY
          </span>
          <h1 className="font-display font-extrabold text-3xl sm:text-5xl uppercase tracking-tight mt-1">
            Conversion Archive
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {(['all', 'spotify_link', 'screenshot'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setFilter(tab)}
              className={`px-4 py-2 border-[1.5px] font-mono text-xs uppercase tracking-wider transition-colors ${
                filter === tab
                  ? 'border-pitch dark:border-volt bg-pitch text-newsprint dark:bg-volt dark:text-pitch font-bold'
                  : 'border-pitch/30 dark:border-hairline bg-white dark:bg-slatecard hover:border-pitch dark:hover:border-volt'
              }`}
            >
              {tab === 'all' ? 'All Runs' : tab === 'spotify_link' ? 'Spotify Links' : 'Screenshots'}
            </button>
          ))}
        </div>
      </div>

      {/* Search Bar */}
      <div className="relative max-w-md">
        <Search className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Filter by playlist, song, or artist..."
          className="w-full pl-10 pr-4 py-3 border-[1.5px] border-pitch dark:border-hairline bg-white dark:bg-slatecard font-mono text-xs focus:outline-none focus:border-signal dark:focus:border-volt"
        />
      </div>

      {/* Archive List */}
      {filtered.length === 0 ? (
        <div className="p-12 border-[1.5px] border-dashed border-pitch/40 dark:border-zinc-700 text-center space-y-4">
          <p className="font-display font-bold text-xl uppercase">
            {jobs.length === 0 ? 'No conversions recorded yet' : 'No matching runs found'}
          </p>
          <p className="font-mono text-xs text-zinc-500">
            Convert a Spotify link or Wrapped screenshot in Studio and your runs will appear here automatically.
          </p>
          <div className="flex justify-center gap-3 pt-1">
            <button
              type="button"
              onClick={() => onStartNew('link')}
              className="px-5 py-2.5 border-[1.5px] border-pitch dark:border-hairline font-mono text-xs uppercase font-bold"
            >
              Paste Spotify Link
            </button>
            <button
              type="button"
              onClick={() => onStartNew('screenshot')}
              className="px-5 py-2.5 bg-pitch dark:bg-volt text-newsprint dark:text-pitch font-mono text-xs uppercase font-bold"
            >
              Scan a Screenshot
            </button>
          </div>
        </div>
      ) : (
        <div className="grid md:grid-cols-2 gap-5">
          {filtered.map((item) => {
            const matchedCount = item.tracks.filter((t) => Boolean(t.matched_id)).length;
            const firstLink = item.result_links[0];
            const isSavedPlaylist = Boolean(firstLink?.url?.includes('/playlist?list='));
            const primaryUrl = isSavedPlaylist
              ? firstLink?.yt_music_url || firstLink?.url || ''
              : firstLink?.youtube_url || firstLink?.url || '';
            const youtubeUrl = firstLink?.youtube_url || primaryUrl;

            return (
              <div
                key={item.job_id}
                className="border-[1.5px] border-pitch dark:border-hairline bg-white dark:bg-slatecard flex flex-col justify-between"
              >
                <div className="p-5 space-y-4">
                  <div className="flex items-center justify-between gap-2 font-mono text-[10px] uppercase tracking-widest">
                    <span className="inline-flex items-center gap-1.5 px-2 py-0.5 bg-pitch/10 dark:bg-white/10">
                      {item.source_type === 'screenshot' ? (
                        <Camera className="w-3 h-3 text-signal dark:text-volt" />
                      ) : (
                        <Link2 className="w-3 h-3 text-signal dark:text-volt" />
                      )}
                      {item.source_type === 'screenshot' ? 'WRAPPED / SCREENSHOT' : 'SPOTIFY EMBED'}
                    </span>
                    <span className="text-zinc-500">{formatCreatedAt(item.created_at)}</span>
                  </div>

                  <div>
                    <h2 className="font-display font-bold text-2xl uppercase">{item.playlist_name}</h2>
                    <p className="font-mono text-xs text-zinc-500 mt-1">
                      {matchedCount}/{item.total_tracks} TRACKS MATCHED · {item.status.toUpperCase()}
                    </p>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {item.tracks.slice(0, 4).map((t) => (
                      <span
                        key={t.track_index}
                        className="px-2 py-1 border border-pitch/20 dark:border-hairline font-mono text-[10px] text-zinc-600 dark:text-zinc-400"
                      >
                        {t.artist ? `${t.artist} — ` : ''}
                        {t.title}
                      </span>
                    ))}
                    {item.tracks.length > 4 && (
                      <span className="px-2 py-1 font-mono text-[10px] text-zinc-500">
                        +{item.tracks.length - 4} more
                      </span>
                    )}
                  </div>
                </div>

                <div className="px-5 py-3.5 border-t border-pitch/20 dark:border-hairline bg-newsprint/60 dark:bg-pitch flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-3">
                    {primaryUrl && (
                      <button
                        type="button"
                        onClick={() => handleCopy(item.job_id, primaryUrl)}
                        className="font-mono text-xs uppercase inline-flex items-center gap-1.5 hover:text-signal dark:hover:text-volt"
                      >
                        {copiedId === item.job_id ? (
                          <Check className="w-3.5 h-3.5" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                        {copiedId === item.job_id ? 'Copied' : 'Copy'}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onOpenJobInStudio(item.job_id)}
                      className="font-mono text-xs uppercase inline-flex items-center gap-1 text-zinc-600 dark:text-zinc-400 hover:text-pitch dark:hover:text-white"
                    >
                      Open in Studio <ArrowUpRight className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {primaryUrl && (
                    <div className="flex items-center gap-2">
                      {isSavedPlaylist ? (
                        <>
                          <a
                            href={primaryUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="px-3 py-1.5 bg-pitch dark:bg-volt text-newsprint dark:text-pitch font-mono text-xs uppercase font-bold inline-flex items-center gap-1 hover:opacity-90"
                          >
                            YT Music <ExternalLink className="w-3 h-3" />
                          </a>
                          <a
                            href={youtubeUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="px-3 py-1.5 border border-pitch dark:border-hairline font-mono text-xs uppercase inline-flex items-center gap-1 hover:bg-pitch/5 dark:hover:bg-white/5"
                          >
                            YouTube <ExternalLink className="w-3 h-3" />
                          </a>
                        </>
                      ) : (
                        <a
                          href={youtubeUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="px-3 py-1.5 bg-pitch dark:bg-volt text-newsprint dark:text-pitch font-mono text-xs uppercase font-bold inline-flex items-center gap-1 hover:opacity-90"
                        >
                          Play Playlist <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
};
