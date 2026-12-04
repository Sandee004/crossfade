import React from 'react';
import { ArrowRight, Camera, Disc3, Link2, Sparkles, Zap } from 'lucide-react';
import type { InputMode, PageRoute } from '../types/crossfade';

interface HomePageProps {
  onLaunchStudio: (mode: InputMode) => void;
  onNavigate: (page: PageRoute) => void;
}

export const HomePage: React.FC<HomePageProps> = ({ onLaunchStudio, onNavigate }) => {
  return (
    <div className="flex flex-col w-full min-w-0 overflow-x-hidden">
      {/* Editorial Marquee Strip */}
      <div className="w-full max-w-full border-b-[1.5px] border-pitch dark:border-hairline bg-pitch text-volt dark:bg-volt dark:text-pitch overflow-hidden py-2.5">
        <div className="flex w-max whitespace-nowrap animate-marquee font-mono text-xs font-semibold uppercase tracking-widest">
          {Array.from({ length: 8 }).map((_, idx) => (
            <span key={idx} className="mx-6">
              SPOTIFY LINK → YOUTUBE ★ WRAPPED SCREENSHOT → YOUTUBE ★ ZERO PREMIUM REQUIRED ★ GUEST INSTANT-PLAY ★
            </span>
          ))}
        </div>
      </div>

      {/* Asymmetric Swiss Poster Hero */}
      <section className="max-w-7xl w-full mx-auto px-4 sm:px-6 py-10 sm:py-20">
        <div className="grid lg:grid-cols-12 gap-8 items-stretch min-w-0">
          <div className="lg:col-span-8 min-w-0 flex flex-col justify-between space-y-8">
            <div className="space-y-5 min-w-0">
              <div className="inline-flex max-w-full flex-wrap items-center gap-2 px-3 py-1 border-[1.5px] border-pitch dark:border-volt/50 bg-white dark:bg-slatecard font-mono text-[11px] uppercase tracking-widest">
                <Sparkles className="w-3.5 h-3.5 shrink-0 text-signal dark:text-volt" />
                <span>WRAPPED SEASON READY // NO SPOTIFY API KEYS</span>
              </div>

              <h1 className="font-display font-bold text-4xl sm:text-6xl xl:text-[74px] leading-[0.98] tracking-tight uppercase break-words">
                Any Link.
                <br />
                Any Wrapped.
                <br />
                <span className="text-signal dark:text-volt">Straight to YouTube.</span>
              </h1>

              <p className="text-base sm:text-lg text-zinc-700 dark:text-zinc-300 max-w-2xl leading-relaxed">
                Paste a public Spotify playlist link—or drop a screenshot of someone&apos;s Spotify Wrapped, Apple Music
                Replay, or IG Story tracklist. Crossfade reads every song, scores studio matches, and builds your
                YouTube &amp; YouTube Music playlist live.
              </p>
            </div>

            {/* Dual-Door Action Strip */}
            <div className="grid sm:grid-cols-2 gap-4 pt-2">
              <button
                type="button"
                onClick={() => onLaunchStudio('link')}
                className="group p-6 text-left border-[1.5px] border-pitch dark:border-hairline bg-white dark:bg-slatecard hover:bg-pitch hover:text-newsprint dark:hover:border-volt transition-all"
              >
                <div className="flex items-center justify-between mb-4">
                  <span className="font-mono text-xs uppercase tracking-widest text-zinc-500 group-hover:text-volt">
                    DOOR 01
                  </span>
                  <Link2 className="w-5 h-5 text-signal dark:text-volt" />
                </div>
                <h2 className="font-display font-bold text-2xl uppercase">Spotify Link</h2>
                <p className="text-xs text-zinc-600 dark:text-zinc-400 group-hover:text-zinc-300 mt-1.5">
                  Reads public playlists directly via embed parsing. Zero Premium account required.
                </p>
                <span className="mt-5 inline-flex items-center gap-1.5 font-mono text-xs uppercase font-semibold text-signal dark:text-volt">
                  Open Link Mode <ArrowRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-1" />
                </span>
              </button>

              <button
                type="button"
                onClick={() => onLaunchStudio('screenshot')}
                className="group p-6 text-left border-[1.5px] border-pitch dark:border-volt bg-pitch text-newsprint dark:bg-volt dark:text-pitch hover:opacity-95 transition-all"
              >
                <div className="flex items-center justify-between mb-4">
                  <span className="font-mono text-xs uppercase tracking-widest opacity-70">
                    DOOR 02 // NEW
                  </span>
                  <Camera className="w-5 h-5" />
                </div>
                <h2 className="font-display font-bold text-2xl uppercase">Wrapped Screenshot</h2>
                <p className="text-xs opacity-80 mt-1.5">
                  Upload or Cmd+V paste up to 4 recap cards. Vision AI combines tracks into one editable list.
                </p>
                <span className="mt-5 inline-flex items-center gap-1.5 font-mono text-xs uppercase font-bold">
                  Scan a Screenshot <ArrowRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-1" />
                </span>
              </button>
            </div>
          </div>

          {/* Right Poster Visual Column */}
          <div className="lg:col-span-4 min-w-0 flex flex-col border-[1.5px] border-pitch dark:border-hairline bg-white dark:bg-slatecard overflow-hidden">
            <div className="relative flex-1 min-h-[300px]">
              <img
                src="https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?auto=format&fit=crop&w=900&q=80"
                alt="High contrast studio microphone and vinyl audio setup"
                className="w-full h-full object-cover grayscale contrast-125"
              />
              <div className="absolute top-3 left-3 px-2.5 py-1 bg-pitch text-volt font-mono text-[10px] uppercase tracking-widest">
                LIVE TELEMETRY // SSE
              </div>
              <div className="absolute bottom-3 right-3 px-3 py-2 bg-newsprint/95 dark:bg-pitch/95 border border-pitch dark:border-volt font-mono text-xs">
                <span className="text-signal dark:text-volt font-bold">≥ 75%</span> AUTO-MATCH GATE
              </div>
            </div>
            <div className="p-5 border-t-[1.5px] border-pitch dark:border-hairline space-y-2">
              <div className="flex items-center justify-between font-mono text-[11px] uppercase text-zinc-500">
                <span>OUTPUT OPTIONS</span>
                <span>0 FRICTION</span>
              </div>
              <p className="text-sm font-medium leading-snug">
                Instant guest <code className="font-mono text-xs text-signal dark:text-volt">watch_videos</code> links
                for YouTube &amp; YT Music, or direct library save via Google OAuth.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Editorial Feature Grid */}
      <section className="w-full border-t-[1.5px] border-pitch dark:border-hairline bg-white/70 dark:bg-slatecard/60">
        <div className="max-w-7xl w-full mx-auto px-4 sm:px-6 py-16">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-10">
            <div className="min-w-0">
              <span className="font-mono text-xs uppercase tracking-widest text-signal dark:text-volt">
                SYSTEM ARCHITECTURE
              </span>
              <h2 className="font-display font-bold text-3xl sm:text-4xl uppercase mt-1">
                Built around real constraints.
              </h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('engine')}
              className="font-mono text-xs uppercase underline underline-offset-4 hover:text-signal dark:hover:text-volt self-start sm:self-auto"
            >
              Inspect Scoring Simulator →
            </button>
          </div>

          <div className="grid md:grid-cols-3 border-[1.5px] border-pitch dark:border-hairline divide-y md:divide-y-0 md:divide-x-[1.5px] divide-pitch dark:divide-hairline bg-newsprint dark:bg-pitch">
            <div className="p-7 space-y-3 min-w-0">
              <Camera className="w-6 h-6 text-signal dark:text-volt" />
              <p className="font-mono text-xs uppercase text-zinc-500">01 // MULTIMODAL VISION</p>
              <h3 className="font-display font-bold text-xl uppercase">Reads Wrapped Chaos</h3>
              <p className="text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">
                Ignores &quot;Top Artists&quot; columns, listening-minute stats, and weird Wrapped fonts—pulling only
                clean Song + Artist pairs you can edit before converting.
              </p>
            </div>

            <div className="p-7 space-y-3 min-w-0">
              <Disc3 className="w-6 h-6 text-signal dark:text-volt" />
              <p className="font-mono text-xs uppercase text-zinc-500">02 // DETERMINISTIC SCORING</p>
              <h3 className="font-display font-bold text-xl uppercase">Studio Versions First</h3>
              <p className="text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">
                Penalizes live concert rips, karaoke tracks, and slowed+reverb edits unless you asked for them.
                Ambiguous matches pause for a 1-click swap.
              </p>
            </div>

            <div className="p-7 space-y-3 min-w-0">
              <Zap className="w-6 h-6 text-signal dark:text-volt" />
              <p className="font-mono text-xs uppercase text-zinc-500">03 // ZERO QUOTA WALLS</p>
              <h3 className="font-display font-bold text-xl uppercase">SQLite Cache + Chunking</h3>
              <p className="text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">
                Cached songs resolve instantly on repeat runs. Huge playlists over 50 tracks auto-split into clean Guest
                links or write straight to your YouTube account.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Editorial Visual Split Banner */}
      <section className="max-w-7xl w-full mx-auto px-4 sm:px-6 py-16">
        <div className="grid md:grid-cols-12 border-[1.5px] border-pitch dark:border-hairline bg-white dark:bg-slatecard overflow-hidden">
          <div className="md:col-span-5 min-w-0 min-h-[240px]">
            <img
              src="https://images.unsplash.com/photo-1514525253161-7a46d19cd819?auto=format&fit=crop&w=900&q=80"
              alt="Concert crowd under warm lights"
              className="w-full h-full object-cover"
            />
          </div>
          <div className="md:col-span-7 min-w-0 p-6 sm:p-10 flex flex-col justify-between gap-6">
            <div className="space-y-3 min-w-0">
              <span className="font-mono text-xs uppercase tracking-widest text-signal dark:text-volt">
                MULTI-PLATFORM BY DEFAULT
              </span>
              <h2 className="font-display font-bold text-2xl sm:text-3xl uppercase leading-tight">
                Spotify Wrapped, Apple Replay, Audiomack, Boomplay—if you can screenshot it, Crossfade plays it.
              </h2>
            </div>
            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                onClick={() => onLaunchStudio('screenshot')}
                className="px-6 py-3.5 bg-pitch dark:bg-volt text-newsprint dark:text-pitch font-mono text-xs uppercase font-bold inline-flex items-center gap-2 hover:opacity-90"
              >
                Launch Studio <ArrowRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => onNavigate('archive')}
                className="px-6 py-3.5 border-[1.5px] border-pitch dark:border-hairline font-mono text-xs uppercase font-semibold hover:bg-pitch/5 dark:hover:bg-white/5"
              >
                View Archive
              </button>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};
