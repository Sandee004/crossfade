import React from 'react';
import { Disc3, Moon, Sun, UserCheck, UserX } from 'lucide-react';
import type { AuthStatusResponse } from '../types';

interface NavbarProps {
  darkMode: boolean;
  onToggleTheme: () => void;
  authStatus: AuthStatusResponse | null;
  onOpenConnectModal: () => void;
}

export const Navbar: React.FC<NavbarProps> = ({
  darkMode,
  onToggleTheme,
  authStatus,
  onOpenConnectModal,
}) => {
  const googleConnected = Boolean(authStatus?.google.connected);
  const spotifyConnected = Boolean(authStatus?.spotify.connected);
  const isConnected = googleConnected || spotifyConnected;

  const statusLabel =
    googleConnected && spotifyConnected
      ? 'YT + Spotify'
      : googleConnected
      ? 'YouTube Linked'
      : spotifyConnected
      ? 'Spotify Linked'
      : 'Guest Mode';

  return (
    <header className="sticky top-0 z-40 border-b border-black/[0.08] dark:border-zinc-800/80 bg-[#F7F7F5]/85 dark:bg-obsidian/85 backdrop-blur-md">
      <div className="max-w-6xl mx-auto px-5 h-16 flex items-center justify-between">
        <a href="#top" className="flex items-center gap-2.5 group">
          <span className="w-8 h-8 rounded-full bg-zinc-900 dark:bg-[#F4F2EC] text-[#F4F2EC] dark:text-obsidian flex items-center justify-center transition-transform duration-500 group-hover:rotate-180">
            <Disc3 className="w-4 h-4" />
          </span>
          <span className="font-display font-bold tracking-tight text-lg">CROSSFADE</span>
        </a>

        <nav className="hidden md:flex items-center gap-8 text-sm font-medium text-zinc-600 dark:text-zinc-400">
          <a href="#converter" className="hover:text-zinc-950 dark:hover:text-white transition-colors">
            Converter
          </a>
          <a href="#how-it-works" className="hover:text-zinc-950 dark:hover:text-white transition-colors">
            How it works
          </a>
          <a href="#modes" className="hover:text-zinc-950 dark:hover:text-white transition-colors">
            Guest vs. Sync
          </a>
          <a href="#faq" className="hover:text-zinc-950 dark:hover:text-white transition-colors">
            FAQ
          </a>
        </nav>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={onOpenConnectModal}
            className={`flex items-center gap-2 px-3.5 py-1.5 rounded-full text-xs font-medium border transition-all cursor-pointer ${
              isConnected
                ? 'border-spotify/40 bg-spotify/10 text-emerald-700 dark:text-spotify'
                : 'border-zinc-300 dark:border-zinc-700 bg-white/70 dark:bg-graphite text-zinc-700 dark:text-zinc-300 hover:border-zinc-400 dark:hover:border-zinc-500'
            }`}
            title="Manage Google & Spotify OAuth connections"
          >
            {isConnected ? (
              <>
                <UserCheck className="w-3.5 h-3.5" />
                <span>{statusLabel}</span>
              </>
            ) : (
              <>
                <UserX className="w-3.5 h-3.5" />
                <span>{statusLabel}</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={onToggleTheme}
            aria-label="Toggle dark and light mode"
            className="w-9 h-9 rounded-full border border-zinc-300 dark:border-zinc-700 bg-white/70 dark:bg-graphite flex items-center justify-center text-zinc-700 dark:text-zinc-300 hover:border-zinc-500 transition-colors"
          >
            {darkMode ? <Sun className="w-4 h-4 text-brass" /> : <Moon className="w-4 h-4" />}
          </button>
        </div>
      </div>
    </header>
  );
};
