import React, { useMemo, useState } from 'react';
import { ChevronDown, ChevronUp, Cpu, Sliders } from 'lucide-react';

const FAQS = [
  {
    q: 'Why does Crossfade not require a Spotify Developer key or Premium?',
    a: 'Public Spotify playlists expose structured track metadata on their embed pages. Crossfade parses that directly via httpx, bypassing Spotify’s Premium and 5-user Development Mode restrictions.',
  },
  {
    q: 'How does the Wrapped / Screenshot extractor stay reliable and quota-safe?',
    a: 'Screenshots are resized to max 1024px wide, hashed (SHA-256) in SQLite so duplicates cost 0 extra calls, rate-limited at 5/hour per IP, and routed through a free Vision AI chain (Gemini → OpenRouter → Groq / Cloudflare) with automatic browser OCR fallback.',
  },
  {
    q: 'What happens if a playlist has 150 unique tracks?',
    a: 'Matches run asynchronously via yt-dlp with gentle pacing and SQLite caching. In Guest Mode, output links automatically slice into 50-track chunks for YouTube and YouTube Music; in Connected Mode, all 150 tracks write into one YouTube playlist.',
  },
];

export const EnginePage: React.FC = () => {
  const [hasDuration, setHasDuration] = useState(true);
  const [titleSim, setTitleSim] = useState(92);
  const [artistMatch, setArtistMatch] = useState(100);
  const [durationDeltaSec, setDurationDeltaSec] = useState(3);
  const [isTopicChannel, setIsTopicChannel] = useState(true);
  const [hasNoiseTag, setHasNoiseTag] = useState(false);
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  const computedScore = useMemo(() => {
    const titleWeight = hasDuration ? 0.4 : 0.5;
    const artistWeight = hasDuration ? 0.3 : 0.4;
    const titlePts = (titleSim / 100) * titleWeight;
    const artistPts = (artistMatch / 100) * artistWeight;
    const durationPts = hasDuration
      ? durationDeltaSec <= 5
        ? 0.2
        : durationDeltaSec <= 15
        ? 0.1
        : durationDeltaSec <= 45
        ? 0.06 * (1 - (durationDeltaSec - 15) / 30)
        : 0
      : 0;
    const topicPts = isTopicChannel ? 0.1 : 0;
    const penalty = hasNoiseTag ? 0.25 : 0;
    return Math.max(0, Math.min(1, titlePts + artistPts + durationPts + topicPts - penalty));
  }, [hasDuration, titleSim, artistMatch, durationDeltaSec, isTopicChannel, hasNoiseTag]);

  const pct = Math.round(computedScore * 100);
  const autoApproved = computedScore >= 0.75;

  return (
    <section className="max-w-7xl w-full mx-auto px-4 sm:px-6 py-8 sm:py-12 space-y-12">
      <div className="pb-6 border-b-[1.5px] border-pitch dark:border-hairline">
        <span className="font-mono text-xs uppercase tracking-widest text-signal dark:text-volt">
          04 // TECHNICAL SPECS
        </span>
        <h1 className="font-display font-extrabold text-3xl sm:text-5xl uppercase tracking-tight mt-1">
          Deterministic Matching Engine
        </h1>
      </div>

      {/* Interactive Scoring Simulator */}
      <div className="grid lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-7 border-[1.5px] border-pitch dark:border-hairline bg-white dark:bg-slatecard p-6 sm:p-8 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2 font-mono text-xs uppercase tracking-widest text-signal dark:text-volt">
              <Sliders className="w-4 h-4" />
              <span>Interactive Score Simulator</span>
            </div>

            <div className="grid grid-cols-2 border border-pitch/30 dark:border-hairline p-0.5 font-mono text-[11px] uppercase">
              <button
                type="button"
                onClick={() => setHasDuration(true)}
                className={`px-3 py-1 ${
                  hasDuration
                    ? 'bg-pitch text-newsprint dark:bg-volt dark:text-pitch font-bold'
                    : 'text-zinc-500'
                }`}
              >
                Spotify Link
              </button>
              <button
                type="button"
                onClick={() => setHasDuration(false)}
                className={`px-3 py-1 ${
                  !hasDuration
                    ? 'bg-pitch text-newsprint dark:bg-volt dark:text-pitch font-bold'
                    : 'text-zinc-500'
                }`}
              >
                Screenshot
              </button>
            </div>
          </div>

          <div className="space-y-5">
            <div>
              <div className="flex justify-between font-mono text-xs mb-1.5">
                <span>TITLE SIMILARITY (MAX {hasDuration ? '0.40' : '0.50'})</span>
                <span>{titleSim}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                value={titleSim}
                onChange={(e) => setTitleSim(Number(e.target.value))}
                className="w-full accent-signal dark:accent-volt"
              />
            </div>

            <div>
              <div className="flex justify-between font-mono text-xs mb-1.5">
                <span>ARTIST MATCH (MAX {hasDuration ? '0.30' : '0.40'})</span>
                <span>{artistMatch}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                value={artistMatch}
                onChange={(e) => setArtistMatch(Number(e.target.value))}
                className="w-full accent-signal dark:accent-volt"
              />
            </div>

            {hasDuration && (
              <div>
                <div className="flex justify-between font-mono text-xs mb-1.5">
                  <span>DURATION DELTA (SECONDS OFF · MAX 0.20)</span>
                  <span>±{durationDeltaSec}s</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={60}
                  value={durationDeltaSec}
                  onChange={(e) => setDurationDeltaSec(Number(e.target.value))}
                  className="w-full accent-signal dark:accent-volt"
                />
              </div>
            )}

            <div className="grid sm:grid-cols-2 gap-3 pt-2">
              <button
                type="button"
                onClick={() => setIsTopicChannel((v) => !v)}
                className={`p-3.5 border-[1.5px] font-mono text-xs uppercase text-left transition-colors ${
                  isTopicChannel
                    ? 'border-pitch dark:border-volt bg-pitch text-newsprint dark:bg-volt dark:text-pitch font-bold'
                    : 'border-pitch/30 dark:border-hairline bg-newsprint dark:bg-pitch'
                }`}
              >
                Official / Topic Channel (+0.10): {isTopicChannel ? 'ON' : 'OFF'}
              </button>

              <button
                type="button"
                onClick={() => setHasNoiseTag((v) => !v)}
                className={`p-3.5 border-[1.5px] font-mono text-xs uppercase text-left transition-colors ${
                  hasNoiseTag
                    ? 'border-signal bg-signal text-white font-bold'
                    : 'border-pitch/30 dark:border-hairline bg-newsprint dark:bg-pitch'
                }`}
              >
                Live / Remix / Cover Penalty (-0.25): {hasNoiseTag ? 'ON' : 'OFF'}
              </button>
            </div>
          </div>
        </div>

        {/* Live Verdict Box */}
        <div className="lg:col-span-5 border-[1.5px] border-pitch dark:border-hairline bg-pitch text-newsprint dark:bg-slatecard p-6 sm:p-8 flex flex-col justify-between">
          <div className="flex items-center justify-between font-mono text-xs uppercase text-zinc-400">
            <span>SCORE VERDICT</span>
            <Cpu className="w-4 h-4 text-volt" />
          </div>

          <div className="my-8 text-center">
            <div className="font-mono text-7xl font-bold tabular-nums text-volt">{pct}%</div>
            <div className="mt-4 inline-block px-3.5 py-1.5 font-mono text-xs uppercase font-bold border border-volt text-volt">
              {autoApproved ? 'AUTO-APPROVED (≥ 75%)' : 'FLAGGED FOR 1-CLICK REVIEW (< 75%)'}
            </div>
          </div>

          <p className="font-mono text-xs text-zinc-400 leading-relaxed">
            In Screenshot mode, duration metadata isn&apos;t present on Wrapped cards, so those 0.20 points automatically
            rebalance across Title (+0.50) and Artist (+0.40) to keep studio accuracy high.
          </p>
        </div>
      </div>

      {/* Accordion FAQ */}
      <div className="space-y-4 max-w-3xl">
        <h2 className="font-display font-bold text-2xl uppercase">Frequently Asked</h2>
        <div className="border-[1.5px] border-pitch dark:border-hairline divide-y-[1.5px] divide-pitch dark:divide-hairline bg-white dark:bg-slatecard">
          {FAQS.map((item, idx) => {
            const isOpen = openFaq === idx;
            return (
              <div key={item.q}>
                <button
                  type="button"
                  onClick={() => setOpenFaq(isOpen ? null : idx)}
                  className="w-full p-5 flex items-center justify-between text-left gap-4"
                >
                  <span className="font-display font-bold text-base">{item.q}</span>
                  {isOpen ? <ChevronUp className="w-4 h-4 shrink-0" /> : <ChevronDown className="w-4 h-4 shrink-0" />}
                </button>
                {isOpen && (
                  <div className="px-5 pb-5 text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">
                    {item.a}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
};
