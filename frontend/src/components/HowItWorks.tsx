import React from 'react';
import { AudioWaveform, Database, Gauge, ShieldCheck } from 'lucide-react';

export const HowItWorks: React.FC = () => {
  return (
    <>
      {/* How It Works Section */}
      <section id="how-it-works" className="py-24 border-t border-zinc-200 dark:border-zinc-800/80">
        <div className="max-w-6xl mx-auto px-5">
          <div className="grid lg:grid-cols-12 gap-12 items-center">
            <div className="lg:col-span-6 space-y-6">
              <span className="font-mono text-xs uppercase tracking-widest text-amber-700 dark:text-brass">
                01 // Deterministic Engine
              </span>
              <h2 className="font-display text-3xl sm:text-4xl font-bold tracking-tight">
                No random live covers or sped-up remixes sneaking into your rotation.
              </h2>
              <p className="text-zinc-600 dark:text-zinc-400 leading-relaxed">
                Every track is normalized and scored against duration, primary artist, and clean title tokens.
                High-confidence matches queue automatically; edge cases pause for a one-click swap.
              </p>

              <div className="grid sm:grid-cols-2 gap-4 pt-2">
                <div className="p-4 rounded-2xl border border-black/[0.08] dark:border-zinc-800 bg-white dark:bg-graphite/60 shadow-xs dark:shadow-none">
                  <Gauge className="w-5 h-5 text-emerald-600 dark:text-spotify mb-3" />
                  <h3 className="font-semibold text-sm">Live Telemetry</h3>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">
                    Streamed track-by-track progress so you never stare at a frozen spinner.
                  </p>
                </div>
                <div className="p-4 rounded-2xl border border-black/[0.08] dark:border-zinc-800 bg-white dark:bg-graphite/60 shadow-xs dark:shadow-none">
                  <Database className="w-5 h-5 text-amber-600 dark:text-brass mb-3" />
                  <h3 className="font-semibold text-sm">Smart Match Cache</h3>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">
                    Previously verified track IDs resolve instantaneously on future runs.
                  </p>
                </div>
              </div>
            </div>

            <div className="lg:col-span-6">
              <div className="relative rounded-3xl overflow-hidden border border-zinc-200 dark:border-zinc-800 aspect-[4/3]">
                <img
                  src="https://images.unsplash.com/photo-1598488035139-bdbb2231ce04?auto=format&fit=crop&w=1000&q=80"
                  alt="Analog audio mixing desk in dark studio"
                  className="w-full h-full object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-obsidian/80 via-obsidian/20 to-transparent flex items-end p-6">
                  <div className="font-mono text-xs text-zinc-200 flex items-center gap-2">
                    <AudioWaveform className="w-4 h-4 text-brass" />
                    <span>DURATION DELTA &lt; 6s · STUDIO VERSION PRIORITY</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Guest vs Connected Modes Section */}
      <section id="modes" className="py-24 border-t border-zinc-200 dark:border-zinc-800/80">
        <div className="max-w-6xl mx-auto px-5">
          <div className="grid lg:grid-cols-12 gap-12 items-center">
            <div className="lg:col-span-5 order-2 lg:order-1">
              <div className="relative rounded-3xl overflow-hidden border border-zinc-200 dark:border-zinc-800 aspect-[4/5]">
                <img
                  src="https://images.unsplash.com/photo-1514525253161-7a46d19cd819?auto=format&fit=crop&w=900&q=80"
                  alt="Warm concert lighting and crowd atmosphere"
                  className="w-full h-full object-cover"
                />
                <div className="absolute bottom-4 left-4 right-4 p-4 rounded-2xl bg-obsidian/85 backdrop-blur-md border border-zinc-700/60 text-white">
                  <div className="flex items-center gap-2 text-xs font-mono text-spotify">
                    <ShieldCheck className="w-4 h-4" />
                    <span>ZERO FORCED SIGNUP WALL</span>
                  </div>
                  <p className="text-xs text-zinc-300 mt-1">
                    Test the engine as a guest first. Connect your library only when you want permanent sync.
                  </p>
                </div>
              </div>
            </div>

            <div className="lg:col-span-7 order-1 lg:order-2 space-y-6">
              <span className="font-mono text-xs uppercase tracking-widest text-amber-700 dark:text-brass">
                02 // Two Ways To Ship
              </span>
              <h2 className="font-display text-3xl sm:text-4xl font-bold tracking-tight">
                Instant guest links or direct-to-library sync.
              </h2>

              <div className="space-y-4">
                <div className="p-6 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white/70 dark:bg-graphite/80">
                  <div className="flex items-center justify-between mb-2">
                    <h3 className="font-display font-bold text-lg">Guest Mode (No Account)</h3>
                    <span className="text-xs font-mono px-2.5 py-1 rounded-full bg-zinc-200 dark:bg-zinc-800">
                      0 Friction
                    </span>
                  </div>
                  <p className="text-sm text-zinc-600 dark:text-zinc-400">
                    Paste any public link and get an immediate playable YouTube queue URL. Playlists over 50 tracks
                    automatically split into clean, ordered parts.
                  </p>
                </div>

                <div className="p-6 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white/70 dark:bg-graphite/80">
                  <div className="flex items-center justify-between mb-2">
                    <h3 className="font-display font-bold text-lg">Connected Library (OAuth)</h3>
                    <span className="text-xs font-mono px-2.5 py-1 rounded-full bg-spotify/15 text-emerald-700 dark:text-spotify">
                      Permanent Save
                    </span>
                  </div>
                  <p className="text-sm text-zinc-600 dark:text-zinc-400">
                    Connect Google or Spotify once to create playlists directly under your own channel or profile,
                    with full support for 150+ track playlists and re-sync diffs.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Compact FAQ */}
      <section id="faq" className="py-20 border-t border-zinc-200 dark:border-zinc-800/80">
        <div className="max-w-3xl mx-auto px-5 space-y-6">
          <div className="text-center space-y-2">
            <span className="font-mono text-xs uppercase tracking-widest text-amber-700 dark:text-brass">
              03 // Details
            </span>
            <h2 className="font-display text-2xl sm:text-3xl font-bold">Quick Questions</h2>
          </div>

          <div className="space-y-3">
            {[
              {
                q: 'What happens if my playlist has 150+ unique tracks?',
                a: 'Conversions run asynchronously with live progress checkpoints. In Guest Mode, output links split neatly into 50-track parts; with a connected account, all tracks write directly into one playlist.',
              },
              {
                q: 'Can I convert in both directions?',
                a: 'Yes. Flip the slider between Spotify → YouTube and YouTube → Spotify at any time—the same matching engine cleans messy video titles and scores studio releases.',
              },
              {
                q: 'Do you store my playlists or credentials?',
                a: 'Guest conversions require zero sign-in. Connected OAuth tokens are scoped strictly to playlist creation and can be revoked anytime.',
              },
            ].map((item) => (
              <div
                key={item.q}
                className="p-5 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white/60 dark:bg-graphite/60"
              >
                <h3 className="font-semibold text-sm">{item.q}</h3>
                <p className="text-xs text-zinc-600 dark:text-zinc-400 mt-1.5 leading-relaxed">{item.a}</p>
              </div>
            ))}
          </div>
        </div>
      </section>
    </>
  );
};
