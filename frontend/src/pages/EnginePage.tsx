import React, { useMemo, useState } from 'react';
import { ChevronDown, ChevronUp, Cpu, Sliders } from 'lucide-react';

const FAQS = [
  {
    q: 'Do I need Spotify Premium or a Spotify login to convert playlists?',
    a: 'No. Just copy any public Spotify playlist link and paste it in. Even if you do not have a Spotify account—or someone only shared a Wrapped screenshot—you can still convert and listen right away.',
  },
  {
    q: 'How do I save the converted playlist permanently to my YouTube Music library?',
    a: 'As a guest, you get instant YouTube Music links ready to play right away (split every 50 songs). To save the entire playlist directly to your YouTube Music library—even with 100+ songs—click Guest Mode in the top bar and connect your Google account once.',
  },
  {
    q: 'Why can I upload up to 4 screenshots at once?',
    a: 'Recap cards like Spotify Wrapped or Apple Music Replay usually only show around 5 songs per slide. Uploading up to 4 screenshots lets you combine multiple cards into a single playlist instead of creating tiny ones.',
  },
  {
    q: 'What if Crossfade picks a live version, remix, or wrong upload?',
    a: 'Crossfade prioritizes official studio versions and skips concert rips, karaoke tracks, or sped-up edits. If a match looks unsure, it pauses and lets you swap to another version in one click.',
  },
  {
    q: 'Is there a limit on screenshot scans?',
    a: 'To keep smart screenshot scanning fast and free for everyone, each person gets 5 smart scans per hour. If you reach that cap, Crossfade switches to built-in text scanning automatically—and you can always edit or add songs manually.',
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
          04 // HOW IT WORKS
        </span>
        <h1 className="font-display font-extrabold text-3xl sm:text-5xl uppercase tracking-tight mt-1">
          How Track Matching Works
        </h1>
        <p className="text-sm sm:text-base text-zinc-600 dark:text-zinc-400 mt-2 max-w-2xl">
          Crossfade checks song titles, artists, track length, and official uploads so you get the original studio track
          instead of random covers or live concert clips.
        </p>
      </div>

      {/* Interactive Match Preview */}
      <div className="grid lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-7 border-[1.5px] border-pitch dark:border-hairline bg-white dark:bg-slatecard p-6 sm:p-8 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2 font-mono text-xs uppercase tracking-widest text-signal dark:text-volt">
              <Sliders className="w-4 h-4" />
              <span>Try the Match Confidence Check</span>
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
                <span>SONG TITLE ACCURACY</span>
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
                <span>ARTIST NAME MATCH</span>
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
                  <span>TRACK LENGTH DIFFERENCE</span>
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
                Official Artist Upload: {isTopicChannel ? 'YES' : 'NO'}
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
                Live / Remix / Cover Version: {hasNoiseTag ? 'YES' : 'NO'}
              </button>
            </div>
          </div>
        </div>

        {/* Live Verdict Box */}
        <div className="lg:col-span-5 border-[1.5px] border-pitch dark:border-hairline bg-pitch text-newsprint dark:bg-slatecard p-6 sm:p-8 flex flex-col justify-between">
          <div className="flex items-center justify-between font-mono text-xs uppercase text-zinc-400">
            <span>MATCH RESULT</span>
            <Cpu className="w-4 h-4 text-volt" />
          </div>

          <div className="my-8 text-center">
            <div className="font-mono text-7xl font-bold tabular-nums text-volt">{pct}%</div>
            <div className="mt-4 inline-block px-3.5 py-1.5 font-mono text-xs uppercase font-bold border border-volt text-volt">
              {autoApproved ? 'MATCHES AUTOMATICALLY (≥ 75%)' : 'PAUSES SO YOU CAN DOUBLE-CHECK (< 75%)'}
            </div>
          </div>

          <p className="font-mono text-xs text-zinc-400 leading-relaxed">
            Screenshots don&apos;t show track length, so Crossfade focuses extra weight on the song title and artist name
            to still find the studio track accurately.
          </p>
        </div>
      </div>

      {/* Accordion FAQ */}
      <div className="space-y-4 max-w-3xl">
        <h2 className="font-display font-bold text-2xl uppercase">Common Questions</h2>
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
