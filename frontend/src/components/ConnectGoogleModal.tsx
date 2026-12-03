import React from 'react';
import { AlertTriangle, CheckCircle2, LogOut, X } from 'lucide-react';
import { getGoogleConnectUrl } from '../api/client';
import type { AuthStatusResponse } from '../types/crossfade';

interface ConnectGoogleModalProps {
  open: boolean;
  onClose: () => void;
  authStatus: AuthStatusResponse | null;
  onDisconnect: () => Promise<void>;
  notice?: string | null;
}

export const ConnectGoogleModal: React.FC<ConnectGoogleModalProps> = ({
  open,
  onClose,
  authStatus,
  onDisconnect,
  notice,
}) => {
  if (!open) return null;

  const google = authStatus?.google;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Connect Google Account"
    >
      <div className="w-full max-w-md border-[1.5px] border-pitch dark:border-volt bg-newsprint dark:bg-slatecard p-6 space-y-5 shadow-2xl">
        <div className="flex items-start justify-between gap-4 border-b border-pitch/20 dark:border-hairline pb-4">
          <div>
            <span className="font-mono text-[10px] uppercase tracking-widest text-signal dark:text-volt">
              YOUTUBE DATA API V3 // OAUTH 2.0
            </span>
            <h2 className="font-display font-bold text-2xl uppercase mt-1">
              YouTube Library Sync
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="w-8 h-8 border border-pitch/30 dark:border-hairline flex items-center justify-center hover:bg-pitch hover:text-newsprint dark:hover:bg-volt dark:hover:text-pitch transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {notice && (
          <div className="flex items-start gap-2.5 p-3 border-[1.5px] border-signal bg-signal/10 font-mono text-xs text-signal dark:text-volt">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{notice}</span>
          </div>
        )}

        <div className="p-4 border-[1.5px] border-pitch/30 dark:border-hairline bg-white dark:bg-pitch space-y-3">
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="font-display font-bold text-base uppercase">Google / YouTube</p>
              <p className="font-mono text-xs text-zinc-500 truncate mt-0.5">
                {google?.connected
                  ? `Connected${google.account_name ? ` as ${google.account_name}` : ''}`
                  : 'Save converted playlists permanently to your YouTube / YT Music library.'}
              </p>
            </div>
          </div>

          {google?.connected ? (
            <div className="flex items-center justify-between gap-3 pt-2 border-t border-pitch/15 dark:border-hairline">
              <span className="inline-flex items-center gap-1.5 font-mono text-xs text-emerald-600 dark:text-volt">
                <CheckCircle2 className="w-4 h-4" />
                ACTIVE SESSION
              </span>
              <button
                type="button"
                onClick={onDisconnect}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 border-[1.5px] border-pitch dark:border-hairline font-mono text-xs uppercase hover:bg-pitch hover:text-newsprint dark:hover:bg-volt dark:hover:text-pitch transition-colors"
              >
                <LogOut className="w-3.5 h-3.5" />
                Disconnect
              </button>
            </div>
          ) : google?.configured ? (
            <a
              href={getGoogleConnectUrl()}
              className="w-full py-3 bg-pitch dark:bg-volt text-newsprint dark:text-pitch font-mono text-xs uppercase font-bold flex items-center justify-center hover:opacity-90 transition-opacity"
            >
              Connect Google Account →
            </a>
          ) : (
            <div className="space-y-2 pt-1">
              <span className="inline-block font-mono text-[10px] uppercase px-2 py-0.5 bg-pitch/10 dark:bg-white/10 text-zinc-600 dark:text-zinc-400">
                GOOGLE OAUTH NOT CONFIGURED
              </span>
              <p className="font-mono text-[11px] text-zinc-500 leading-relaxed">
                Add <code className="text-pitch dark:text-volt">GOOGLE_CLIENT_ID</code> and{' '}
                <code className="text-pitch dark:text-volt">GOOGLE_CLIENT_SECRET</code> in{' '}
                <code className="text-pitch dark:text-volt">backend/.env</code> to enable direct library saving. Guest
                Mode instant-play links for YouTube &amp; YouTube Music work right now without signing in.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
