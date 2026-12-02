import { useEffect } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Check, LogOut, X } from 'lucide-react';
import type { AuthMode, ConnectedAccounts, Platform } from '../types';
import { SpotifyLogo, YouTubeLogo } from './BrandMarks';

interface AccountModalProps {
  open: boolean;
  authMode: AuthMode;
  accounts: ConnectedAccounts;
  onClose: () => void;
  onTogglePlatformAccount: (platform: Platform) => void;
  onSwitchToGuest: () => void;
  onConnectBoth: () => void;
}

export function AccountModal({
  open,
  authMode,
  accounts,
  onClose,
  onTogglePlatformAccount,
  onSwitchToGuest,
  onConnectBoth,
}: AccountModalProps) {
  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  const anyConnected = accounts.spotify || accounts.youtube;

  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="account-modal-title"
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            onClick={onClose}
            className="fixed inset-0 bg-black/60 backdrop-blur-xs"
          />

          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 8 }}
            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            className="relative z-10 w-full max-w-md rounded-2xl border border-black/[0.1] bg-[#FFFFFF] p-6 text-[#111114] shadow-2xl dark:border-white/[0.1] dark:bg-[#141418] dark:text-[#F5F5F7]"
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2
                  id="account-modal-title"
                  className="font-display text-xl font-semibold tracking-tight"
                >
                  Connected Libraries
                </h2>
                <p className="mt-1 text-sm text-[#5A5A66] dark:text-[#9A9AA8]">
                  Link Spotify or YouTube to save converted playlists straight into your account, or continue as a guest.
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close account settings"
                className="flex h-10 w-10 items-center justify-center rounded-lg text-[#5A5A66] transition-colors hover:bg-black/[0.05] hover:text-[#111114] dark:text-[#9A9AA8] dark:hover:bg-white/[0.06] dark:hover:text-[#F5F5F7]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-6 space-y-3">
              {/* Spotify Account Row */}
              <div className="flex items-center justify-between gap-4 rounded-xl border border-black/[0.08] bg-[#F7F7F5] p-4 dark:border-white/[0.08] dark:bg-[#1B1B21]">
                <div className="flex items-center gap-3.5 min-w-0">
                  <SpotifyLogo className="h-9 w-9 shrink-0" />
                  <div className="min-w-0">
                    <p className="text-sm font-semibold truncate">Spotify</p>
                    <p className="text-xs text-[#5A5A66] truncate dark:text-[#9A9AA8]">
                      {accounts.spotify
                        ? `Connected as ${accounts.handle}`
                        : 'Save playlists directly to Spotify'}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onTogglePlatformAccount('spotify')}
                  className={`h-10 rounded-lg px-4 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    accounts.spotify
                      ? 'border border-black/[0.12] bg-white text-[#111114] hover:bg-black/[0.04] dark:border-white/[0.14] dark:bg-[#141418] dark:text-[#F5F5F7] dark:hover:bg-white/[0.08]'
                      : 'bg-[#1DB954] text-[#0B0B0D] hover:bg-[#18A349]'
                  }`}
                >
                  {accounts.spotify ? 'Disconnect' : 'Connect'}
                </button>
              </div>

              {/* YouTube / Google Account Row */}
              <div className="flex items-center justify-between gap-4 rounded-xl border border-black/[0.08] bg-[#F7F7F5] p-4 dark:border-white/[0.08] dark:bg-[#1B1B21]">
                <div className="flex items-center gap-3.5 min-w-0">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center">
                    <YouTubeLogo className="h-6 w-9" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold truncate">YouTube / Google</p>
                    <p className="text-xs text-[#5A5A66] truncate dark:text-[#9A9AA8]">
                      {accounts.youtube
                        ? `Connected as ${accounts.displayName}`
                        : 'Create permanent YouTube playlists'}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onTogglePlatformAccount('youtube')}
                  className={`h-10 rounded-lg px-4 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    accounts.youtube
                      ? 'border border-black/[0.12] bg-white text-[#111114] hover:bg-black/[0.04] dark:border-white/[0.14] dark:bg-[#141418] dark:text-[#F5F5F7] dark:hover:bg-white/[0.08]'
                      : 'bg-[#E62117] text-white hover:bg-[#CC1B12]'
                  }`}
                >
                  {accounts.youtube ? 'Disconnect' : 'Connect'}
                </button>
              </div>
            </div>

            <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-black/[0.08] pt-5 dark:border-white/[0.08]">
              {authMode === 'connected' && anyConnected ? (
                <button
                  type="button"
                  onClick={() => {
                    onSwitchToGuest();
                    onClose();
                  }}
                  className="inline-flex h-10 items-center gap-2 rounded-lg px-3 text-xs font-medium text-[#5A5A66] transition-colors hover:bg-black/[0.05] hover:text-[#111114] whitespace-nowrap shrink-0 dark:text-[#9A9AA8] dark:hover:bg-white/[0.06] dark:hover:text-[#F5F5F7]"
                >
                  <LogOut className="h-4 w-4" aria-hidden="true" />
                  Switch to Guest Mode
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    onConnectBoth();
                    onClose();
                  }}
                  className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#111114] px-4 text-xs font-semibold text-[#F5F5F7] transition-colors hover:bg-[#27272E] whitespace-nowrap shrink-0 dark:bg-[#F5F5F7] dark:text-[#0B0B0D] dark:hover:bg-[#E2E2E8]"
                >
                  <Check className="h-4 w-4" aria-hidden="true" />
                  Connect Both Accounts
                </button>
              )}

              <button
                type="button"
                onClick={onClose}
                className="h-10 rounded-lg border border-black/[0.12] px-4 text-xs font-semibold text-[#111114] transition-colors hover:bg-black/[0.04] whitespace-nowrap shrink-0 dark:border-white/[0.14] dark:text-[#F5F5F7] dark:hover:bg-white/[0.06]"
              >
                Done
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
