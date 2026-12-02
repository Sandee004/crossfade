import { ArrowRight } from 'lucide-react';
import type { AuthMode } from '../types';

interface HowItWorksProps {
  authMode: AuthMode;
  onChooseGuest: () => void;
  onChooseConnect: () => void;
}

export function HowItWorks({
  authMode,
  onChooseGuest,
  onChooseConnect,
}: HowItWorksProps) {
  return (
    <section
      id="how-it-works"
      className="mx-auto max-w-[1200px] border-t border-black/[0.08] px-6 py-20 dark:border-white/[0.08]"
    >
      <div className="max-w-2xl">
        <h2 className="font-display text-2xl font-semibold tracking-tight text-[#111114] md:text-3xl dark:text-[#F5F5F7]">
          Two ways to move your music
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-[#5A5A66] dark:text-[#9A9AA8]">
          No forced signup wall before you see your tracks matched. Pick guest mode when you just want a link fast, or connect your accounts to keep everything synced in your library.
        </p>
      </div>

      <div className="mt-10 grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Asymmetric Card 1: Guest Mode (7 cols) */}
        <div className="flex flex-col justify-between rounded-2xl border border-black/[0.08] bg-[#FFFFFF] p-7 lg:col-span-7 dark:border-white/[0.08] dark:bg-[#141418]">
          <div>
            <p className="font-mono text-xs text-[#5A5A66] dark:text-[#8E8E9C]">
              01 · Zero-signup path
            </p>
            <h3 className="mt-2 font-display text-xl font-semibold text-[#111114] dark:text-[#F5F5F7]">
              Continue as a guest with instant-play queues
            </h3>
            <p className="mt-2.5 max-w-xl text-sm leading-relaxed text-[#5A5A66] dark:text-[#9A9AA8]">
              Drop a Spotify playlist link and walk away with a direct YouTube queue URL in seconds. For marathon playlists over 50 songs, Crossfade automatically divides the queue into clean, sequential parts so nothing gets truncated.
            </p>

            <div className="mt-6 grid grid-cols-1 gap-4 border-t border-black/[0.07] pt-5 sm:grid-cols-2 dark:border-white/[0.07]">
              <div>
                <p className="text-xs font-semibold text-[#111114] dark:text-[#F5F5F7]">
                  Automatic 50-track splitting
                </p>
                <p className="mt-1 text-xs leading-relaxed text-[#5A5A66] dark:text-[#8E8E9C]">
                  A 112-track Spotify archive becomes Parts 1, 2, and 3—each ready to open or share immediately.
                </p>
              </div>
              <div>
                <p className="text-xs font-semibold text-[#111114] dark:text-[#F5F5F7]">
                  Save afterward if you change your mind
                </p>
                <p className="mt-1 text-xs leading-relaxed text-[#5A5A66] dark:text-[#8E8E9C]">
                  Connect your account right from the results screen to merge and save without re-converting.
                </p>
              </div>
            </div>
          </div>

          <div className="mt-7">
            <button
              type="button"
              onClick={onChooseGuest}
              className="inline-flex h-10 items-center gap-2 text-xs font-semibold text-[#111114] underline decoration-black/25 underline-offset-4 transition-colors hover:decoration-[#111114] dark:text-[#F5F5F7] dark:decoration-white/25 dark:hover:decoration-white"
            >
              {authMode === 'guest' ? 'Try Guest Converter' : 'Switch to Guest Mode'}
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Asymmetric Card 2: Connected Accounts (5 cols) */}
        <div className="flex flex-col justify-between rounded-2xl border border-black/[0.08] bg-[#FFFFFF] p-7 lg:col-span-5 dark:border-white/[0.08] dark:bg-[#141418]">
          <div>
            <p className="font-mono text-xs text-[#5A5A66] dark:text-[#8E8E9C]">
              02 · Direct library sync
            </p>
            <h3 className="mt-2 font-display text-xl font-semibold text-[#111114] dark:text-[#F5F5F7]">
              Connect Spotify or YouTube
            </h3>
            <p className="mt-2.5 text-sm leading-relaxed text-[#5A5A66] dark:text-[#9A9AA8]">
              When your account is linked, converted playlists land straight inside your Spotify or YouTube Music library—preserving order, artwork metadata, and letting you swap live cuts or remixes before you press play.
            </p>
          </div>

          <div className="mt-7 border-t border-black/[0.07] pt-5 dark:border-white/[0.07]">
            <button
              type="button"
              onClick={onChooseConnect}
              className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#111114] px-4 text-xs font-semibold text-[#F5F5F7] transition-colors hover:bg-[#27272E] whitespace-nowrap dark:bg-[#F5F5F7] dark:text-[#0B0B0D] dark:hover:bg-[#E2E2E8]"
            >
              {authMode === 'connected' ? 'Manage Connected Libraries' : 'Connect Accounts'}
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
