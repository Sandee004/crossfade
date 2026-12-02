import type { AuthMode, ConnectedAccounts } from '../types';

interface HeaderProps {
  authMode: AuthMode;
  accounts: ConnectedAccounts;
  onOpenAccountModal: () => void;
  onNavigateSection: (sectionId: string) => void;
}

export function Header({
  authMode,
  accounts,
  onOpenAccountModal,
  onNavigateSection,
}: HeaderProps) {
  const isConnected = authMode === 'connected' && (accounts.spotify || accounts.youtube);

  return (
    <header className="sticky top-0 z-40 h-16 border-b border-black/[0.08] bg-[#F7F7F5]/90 backdrop-blur-md transition-colors duration-200 dark:border-white/[0.08] dark:bg-[#0B0B0D]/90">
      <div className="mx-auto flex h-full max-w-[1200px] items-center justify-between gap-8 px-6">
        {/* Zone 1: Single text element wordmark */}
        <a
          href="#converter"
          onClick={(e) => {
            e.preventDefault();
            onNavigateSection('converter');
          }}
          className="font-display text-xl font-bold tracking-tight text-[#111114] whitespace-nowrap shrink-0 dark:text-[#F5F5F7]"
        >
          Crossfade
        </a>

        {/* Zone 2: Clean single-line navigation links */}
        <nav
          aria-label="Primary"
          className="hidden items-center gap-7 text-sm font-medium text-[#5A5A66] md:flex dark:text-[#9A9AA8]"
        >
          <a
            href="#converter"
            onClick={(e) => {
              e.preventDefault();
              onNavigateSection('converter');
            }}
            className="whitespace-nowrap shrink-0 transition-colors duration-150 hover:text-[#111114] hover:underline underline-offset-4 dark:hover:text-[#F5F5F7]"
          >
            Converter
          </a>
          <a
            href="#sample-decks"
            onClick={(e) => {
              e.preventDefault();
              onNavigateSection('sample-decks');
            }}
            className="whitespace-nowrap shrink-0 transition-colors duration-150 hover:text-[#111114] hover:underline underline-offset-4 dark:hover:text-[#F5F5F7]"
          >
            Sample Decks
          </a>
          <a
            href="#how-it-works"
            onClick={(e) => {
              e.preventDefault();
              onNavigateSection('how-it-works');
            }}
            className="whitespace-nowrap shrink-0 transition-colors duration-150 hover:text-[#111114] hover:underline underline-offset-4 dark:hover:text-[#F5F5F7]"
          >
            How It Works
          </a>
        </nav>

        {/* Zone 3: Single primary action */}
        <div className="flex items-center shrink-0">
          <button
            type="button"
            onClick={onOpenAccountModal}
            className="h-10 rounded-lg bg-[#111114] px-4 text-sm font-medium text-[#F5F5F7] transition-colors duration-150 hover:bg-[#27272E] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1DB954] whitespace-nowrap shrink-0 dark:bg-[#F5F5F7] dark:text-[#0B0B0D] dark:hover:bg-[#E2E2E8]"
          >
            {isConnected ? accounts.displayName : 'Connect Account'}
          </button>
        </div>
      </div>
    </header>
  );
}
