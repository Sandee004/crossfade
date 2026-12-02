import { ArrowUpRight } from 'lucide-react';
import type { SamplePlaylist } from '../types';
import { PlaylistArtwork } from './PlaylistArtwork';

interface SampleDecksProps {
  playlists: SamplePlaylist[];
  onSelectPlaylist: (playlist: SamplePlaylist, autoStart: boolean) => void;
}

export function SampleDecks({ playlists, onSelectPlaylist }: SampleDecksProps) {
  return (
    <section
      id="sample-decks"
      className="mx-auto max-w-[1200px] border-t border-black/[0.08] px-6 py-20 dark:border-white/[0.08]"
    >
      <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
        <div>
          <h2 className="font-display text-2xl font-semibold tracking-tight text-[#111114] md:text-3xl dark:text-[#F5F5F7]">
            Try a sample playlist
          </h2>
          <p className="mt-1.5 max-w-xl text-sm leading-relaxed text-[#5A5A66] dark:text-[#9A9AA8]">
            Pick any curated deck below to load its link immediately—including a 112-track archive that demonstrates multi-part guest YouTube splitting.
          </p>
        </div>
        <p className="text-xs font-medium text-[#5A5A66] dark:text-[#8E8E9C]">
          Click any deck to run conversion immediately
        </p>
      </div>

      <div className="mt-10 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
        {playlists.map((playlist) => {
          const directionLabel =
            playlist.sourcePlatform === 'spotify'
              ? 'Spotify → YouTube'
              : 'YouTube → Spotify';

          return (
            <button
              key={playlist.id}
              type="button"
              onClick={() => onSelectPlaylist(playlist, true)}
              className="group flex flex-col rounded-2xl border border-black/[0.08] bg-[#FFFFFF] p-4 text-left transition-all duration-200 hover:-translate-y-0.5 hover:border-black/[0.2] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1DB954] dark:border-white/[0.08] dark:bg-[#141418] dark:hover:border-white/[0.2]"
            >
              <div className="relative aspect-square w-full overflow-hidden rounded-xl">
                <PlaylistArtwork
                  src={playlist.coverUrl}
                  alt={`${playlist.title} playlist cover`}
                  title={playlist.title}
                  cropTight={playlist.cropTight}
                  className="h-full w-full rounded-xl border-0"
                />
              </div>

              <div className="mt-4 flex flex-1 flex-col justify-between">
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="font-display text-base font-semibold leading-snug text-[#111114] dark:text-[#F5F5F7]">
                      {playlist.title}
                    </h3>
                    <ArrowUpRight
                      className="mt-0.5 h-4 w-4 shrink-0 text-[#5A5A66] transition-transform duration-150 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-[#111114] dark:text-[#8E8E9C] dark:group-hover:text-[#F5F5F7]"
                      aria-hidden="true"
                    />
                  </div>
                  <p className="mt-1.5 text-xs leading-relaxed text-[#5A5A66] dark:text-[#9A9AA8]">
                    {playlist.description}
                  </p>
                </div>

                <div className="mt-4 flex flex-wrap items-center gap-x-2 gap-y-1 border-t border-black/[0.06] pt-3 text-xs text-[#5A5A66] dark:border-white/[0.06] dark:text-[#8E8E9C]">
                  <span
                    className={
                      playlist.sourcePlatform === 'spotify'
                        ? 'font-semibold text-[#15803D] dark:text-[#1DB954]'
                        : 'font-semibold text-[#C81D15] dark:text-[#FF5A52]'
                    }
                  >
                    {directionLabel}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">{playlist.trackCount} tracks</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">{playlist.totalDuration}</span>
                </div>
              </div>
            </button>
          );
        })}
      </div>
    </section>
  );
}
