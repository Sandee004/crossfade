import React, { useState } from 'react';
import { ArrowUpRight, Check, Disc3 } from 'lucide-react';

export const Footer: React.FC = () => {
  const [email, setEmail] = useState('');
  const [subscribed, setSubscribed] = useState(false);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.includes('@')) return;
    setSubscribed(true);
    setEmail('');
  };

  return (
    <footer className="border-t border-black/[0.08] dark:border-zinc-800/80 py-14 bg-white/70 dark:bg-graphite/40">
      <div className="max-w-6xl mx-auto px-5 grid md:grid-cols-12 gap-10 items-start">
        <div className="md:col-span-5 space-y-3">
          <div className="flex items-center gap-2">
            <Disc3 className="w-5 h-5 text-amber-600 dark:text-brass" />
            <span className="font-display font-bold tracking-tight">CROSSFADE</span>
          </div>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 max-w-sm leading-relaxed">
            Built for listeners who curate across platforms. Fast deterministic track matching with zero forced walls.
          </p>
        </div>

        <div className="md:col-span-3 flex flex-col gap-2 text-xs text-zinc-600 dark:text-zinc-400">
          <span className="font-mono uppercase tracking-widest text-[10px] text-zinc-400 mb-1">Navigate</span>
          <a href="#converter" className="hover:text-zinc-950 dark:hover:text-white transition-colors">
            Converter
          </a>
          <a href="#how-it-works" className="hover:text-zinc-950 dark:hover:text-white transition-colors">
            Matching Engine
          </a>
          <a href="#modes" className="hover:text-zinc-950 dark:hover:text-white transition-colors">
            Guest vs. Sync
          </a>
          <a href="#faq" className="hover:text-zinc-950 dark:hover:text-white transition-colors">
            FAQ
          </a>
        </div>

        <div className="md:col-span-4 space-y-2.5">
          <span className="font-mono uppercase tracking-widest text-[10px] text-zinc-400">
            Changelog & Apple Music Beta
          </span>
          {subscribed ? (
            <div className="flex items-center gap-2 text-xs text-emerald-600 dark:text-spotify font-medium py-2">
              <Check className="w-4 h-4" />
              <span>You’re on the list for new platform drops.</span>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="flex gap-2">
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@domain.com"
                className="flex-1 px-3.5 py-2 rounded-xl bg-white dark:bg-obsidian border border-zinc-300 dark:border-zinc-700 text-xs focus:outline-none focus:ring-1 focus:ring-brass"
              />
              <button
                type="submit"
                className="px-3.5 py-2 rounded-xl bg-zinc-900 dark:bg-[#F4F2EC] text-white dark:text-obsidian text-xs font-semibold inline-flex items-center gap-1 hover:opacity-90"
              >
                Join <ArrowUpRight className="w-3.5 h-3.5" />
              </button>
            </form>
          )}
        </div>
      </div>

      <div className="max-w-6xl mx-auto px-5 mt-10 pt-6 border-t border-zinc-200/70 dark:border-zinc-800/70 flex flex-col sm:flex-row justify-between items-center gap-3 text-[11px] font-mono text-zinc-500">
        <span>© {new Date().getFullYear()} CROSSFADE AUDIO TOOLS</span>
        <span>SPOTIFY ↔ YOUTUBE BI-DIRECTIONAL TRANSFER</span>
      </div>
    </footer>
  );
};
