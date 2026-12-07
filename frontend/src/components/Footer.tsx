import React from 'react';
import { ArrowUpRight } from 'lucide-react';
import type { InputMode, PageRoute } from '../types/crossfade';

interface FooterProps {
  onNavigate: (page: PageRoute) => void;
  onLaunchStudio: (mode: InputMode) => void;
}

export const Footer: React.FC<FooterProps> = ({ onNavigate, onLaunchStudio }) => {
  return (
    <footer className="w-full border-t-[1.5px] border-pitch dark:border-hairline bg-white dark:bg-slatecard">
      <div className="max-w-7xl w-full mx-auto px-4 sm:px-6 py-12 grid md:grid-cols-12 gap-10">
        <div className="md:col-span-5 min-w-0 space-y-3">
          <div className="flex items-center gap-2.5">
            <span className="w-6 h-6 bg-pitch dark:bg-volt text-newsprint dark:text-pitch font-display font-extrabold text-xs flex items-center justify-center">
              CF
            </span>
            <span className="font-display font-extrabold tracking-tight">CROSSFADE</span>
          </div>
          <p className="text-sm text-zinc-600 dark:text-zinc-400 max-w-sm leading-relaxed">
            Turn public Spotify playlist links and Wrapped screenshots straight into YouTube Music playlists—built to
            share and discover new music without forced signup walls.
          </p>
        </div>

        <div className="md:col-span-3 min-w-0 space-y-2.5 font-mono text-xs uppercase tracking-wider">
          <p className="text-zinc-500 dark:text-zinc-500 mb-2">Index</p>
          <button
            type="button"
            onClick={() => onNavigate('home')}
            className="block hover:text-signal dark:hover:text-volt transition-colors"
          >
            01 // Overview
          </button>
          <button
            type="button"
            onClick={() => onNavigate('studio')}
            className="block hover:text-signal dark:hover:text-volt transition-colors"
          >
            02 // Converter Studio
          </button>
          <button
            type="button"
            onClick={() => onNavigate('archive')}
            className="block hover:text-signal dark:hover:text-volt transition-colors"
          >
            03 // Conversion Archive
          </button>
          <button
            type="button"
            onClick={() => onNavigate('engine')}
            className="block hover:text-signal dark:hover:text-volt transition-colors"
          >
            04 // How It Works
          </button>
        </div>

        <div className="md:col-span-4 min-w-0 space-y-3">
          <p className="font-mono text-xs uppercase tracking-wider text-zinc-500">
            Quick Entry
          </p>
          <p className="text-xs text-zinc-600 dark:text-zinc-400 leading-relaxed">
            Guest links open straight in YouTube Music (50 songs per part), or connect Google to save full playlists to
            your library.
          </p>
          <div className="flex flex-wrap gap-2 pt-1">
            <button
              type="button"
              onClick={() => onLaunchStudio('link')}
              className="px-3.5 py-2 border-[1.5px] border-pitch dark:border-hairline font-mono text-[11px] uppercase font-semibold inline-flex items-center gap-1 hover:border-signal dark:hover:border-volt"
            >
              Spotify Link <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onLaunchStudio('screenshot')}
              className="px-3.5 py-2 border-[1.5px] border-pitch dark:border-volt bg-pitch dark:bg-volt text-newsprint dark:text-pitch font-mono text-[11px] uppercase font-bold inline-flex items-center gap-1 hover:opacity-90"
            >
              Wrapped Scan <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      <div className="border-t border-pitch/20 dark:border-hairline px-4 sm:px-6 py-4 max-w-7xl w-full mx-auto flex flex-col sm:flex-row justify-between gap-2 font-mono text-[11px] uppercase tracking-wider text-zinc-500">
        <span>© {new Date().getFullYear()} CROSSFADE</span>
        <span>SPOTIFY LINKS &amp; SCREENSHOTS → YOUTUBE MUSIC</span>
      </div>
    </footer>
  );
};
