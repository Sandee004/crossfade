import React from 'react';
import { AlertCircle, CheckCircle2, LogOut, X } from 'lucide-react';
import type { AuthStatusResponse } from '../types';
import { getOAuthConnectUrl } from '../api';
import { SpotifyLogo, YouTubeLogo } from './PlatformLogos';

interface ConnectAccountModalProps {
  open: boolean;
  onClose: () => void;
  authStatus: AuthStatusResponse | null;
  onDisconnect: (provider: 'google' | 'spotify') => Promise<void>;
  notice?: string | null;
}

export const ConnectAccountModal: React.FC<ConnectAccountModalProps> = ({
  open,
  onClose,
  authStatus,
  onDisconnect,
  notice,
}) => {
  if (!open) return null;

  const google = authStatus?.google;
  const spotify = authStatus?.spotify;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Connect accounts"
    >
      <div className="w-full max-w-md rounded-3xl border border-black/[0.08] dark:border-zinc-800 bg-white dark:bg-graphite p-6 shadow-2xl space-y-5">
        <div className="flex items-start justify-between gap-4">
          <div>
            <span className="font-mono text-[10px] uppercase tracking-widest text-amber-700 dark:text-brass">
              Library Sync // OAuth 2.0
            </span>
            <h2 className="font-display text-xl font-bold mt-1">Connect Your Accounts</h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">
              Optional for Spotify → YouTube (Guest Mode works without login). Required to save playlists directly to
              your YouTube or Spotify library.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-1.5 rounded-xl text-zinc-400 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {notice && (
          <div className="flex items-start gap-2.5 p-3 rounded-2xl border border-amber-500/30 bg-amber-500/10 text-xs text-amber-800 dark:text-amber-200">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{notice}</span>
          </div>
        )}

        <div className="space-y-3">
          {/* Google / YouTube */}
          <div className="p-4 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-obsidian/70 space-y-2.5">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <YouTubeLogo className="w-7 h-5 shrink-0" />
                <div className="min-w-0">
                  <p className="text-sm font-semibold">YouTube (Google)</p>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400 truncate">
                    {google?.connected
                      ? `Connected${google.account_name ? ` as ${google.account_name}` : ''}`
                      : 'Create playlists directly in your YouTube library'}
                  </p>
                </div>
              </div>

              {google?.connected ? (
                <button
                  type="button"
                  onClick={() => onDisconnect('google')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-zinc-300 dark:border-zinc-700 text-xs font-medium hover:bg-zinc-200/60 dark:hover:bg-zinc-800 shrink-0"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  Disconnect
                </button>
              ) : google?.configured ? (
                <a
                  href={getOAuthConnectUrl('google')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-zinc-900 dark:bg-[#F4F2EC] text-white dark:text-obsidian text-xs font-semibold hover:opacity-90 shrink-0"
                >
                  Connect
                </a>
              ) : (
                <span className="text-[11px] font-mono px-2.5 py-1 rounded-lg bg-zinc-200/80 dark:bg-zinc-800 text-zinc-500 shrink-0">
                  Not configured
                </span>
              )}
            </div>

            {!google?.connected && google && !google.configured && (
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400 leading-relaxed">
                Set <code className="font-mono">GOOGLE_CLIENT_ID</code> and{' '}
                <code className="font-mono">GOOGLE_CLIENT_SECRET</code> in{' '}
                <code className="font-mono">backend/.env</code> to enable Google OAuth. Guest instant-play links still
                work without it.
              </p>
            )}
          </div>

          {/* Spotify */}
          <div className="p-4 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-obsidian/70 space-y-2.5">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <SpotifyLogo className="w-6 h-6 shrink-0" />
                <div className="min-w-0">
                  <p className="text-sm font-semibold">Spotify</p>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400 truncate">
                    {spotify?.connected
                      ? `Connected${spotify.account_name ? ` as ${spotify.account_name}` : ''}`
                      : 'Search & save YouTube playlists to Spotify'}
                  </p>
                </div>
              </div>

              {spotify?.connected ? (
                <button
                  type="button"
                  onClick={() => onDisconnect('spotify')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-zinc-300 dark:border-zinc-700 text-xs font-medium hover:bg-zinc-200/60 dark:hover:bg-zinc-800 shrink-0"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  Disconnect
                </button>
              ) : spotify?.configured ? (
                <a
                  href={getOAuthConnectUrl('spotify')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-spotify text-obsidian text-xs font-semibold hover:opacity-90 shrink-0"
                >
                  Connect
                </a>
              ) : (
                <span className="text-[11px] font-mono px-2.5 py-1 rounded-lg bg-zinc-200/80 dark:bg-zinc-800 text-zinc-500 shrink-0">
                  Not configured
                </span>
              )}
            </div>

            {!spotify?.connected && spotify && !spotify.configured && (
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400 leading-relaxed">
                Set <code className="font-mono">SPOTIFY_CLIENT_ID</code> and{' '}
                <code className="font-mono">SPOTIFY_CLIENT_SECRET</code> in{' '}
                <code className="font-mono">backend/.env</code> to enable Spotify OAuth &amp; YouTube → Spotify search.
              </p>
            )}
          </div>
        </div>

        {(google?.connected || spotify?.connected) && (
          <div className="flex items-center gap-2 text-xs text-emerald-700 dark:text-spotify pt-1">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>Your OAuth tokens are stored securely for this session.</span>
          </div>
        )}
      </div>
    </div>
  );
};
