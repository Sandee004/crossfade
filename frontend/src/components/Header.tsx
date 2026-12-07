import React, { useState } from 'react';
import { Menu, Moon, Sun, UserCheck, UserX, X } from 'lucide-react';
import type { AuthStatusResponse, PageRoute } from '../types/crossfade';

interface HeaderProps {
  currentPage: PageRoute;
  onNavigate: (page: PageRoute) => void;
  darkMode: boolean;
  onToggleTheme: () => void;
  authStatus: AuthStatusResponse | null;
  onOpenConnectModal: () => void;
  archiveCount: number;
}

const NAV_ITEMS: { id: PageRoute; num: string; label: string }[] = [
  { id: 'home', num: '01', label: 'Overview' },
  { id: 'studio', num: '02', label: 'Studio' },
  { id: 'archive', num: '03', label: 'Archive' },
  { id: 'engine', num: '04', label: 'How It Works' },
];

export const Header: React.FC<HeaderProps> = ({
  currentPage,
  onNavigate,
  darkMode,
  onToggleTheme,
  authStatus,
  onOpenConnectModal,
  archiveCount,
}) => {
  const [mobileOpen, setMobileOpen] = useState(false);
  const isConnected = Boolean(authStatus?.google.connected);

  const handleNav = (page: PageRoute) => {
    onNavigate(page);
    setMobileOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <header className="sticky top-0 z-50 w-full border-b-[1.5px] border-pitch dark:border-hairline bg-newsprint/95 dark:bg-pitch/95 backdrop-blur-md">
      <div className="max-w-7xl w-full mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
        {/* Brand Mark */}
        <button
          type="button"
          onClick={() => handleNav('home')}
          className="flex items-center gap-3 group text-left min-w-0"
        >
          <span className="w-8 h-8 bg-pitch dark:bg-volt text-newsprint dark:text-pitch font-display font-extrabold text-sm flex items-center justify-center tracking-tighter">
            CF
          </span>
          <div className="leading-none">
            <span className="font-display font-extrabold tracking-tight text-base block">
              CROSSFADE
            </span>
            <span className="font-mono text-[10px] tracking-widest uppercase text-zinc-600 dark:text-zinc-400">
              YT-ENGINE // V2
            </span>
          </div>
        </button>

        {/* Desktop Navigation */}
        <nav className="hidden md:flex items-center border-x-[1.5px] border-pitch/20 dark:border-hairline h-full">
          {NAV_ITEMS.map((item) => {
            const active = currentPage === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNav(item.id)}
                className={`h-full px-5 flex items-center gap-2 font-mono text-xs uppercase tracking-wider border-r-[1.5px] last:border-r-0 border-pitch/20 dark:border-hairline transition-colors ${
                  active
                    ? 'bg-pitch text-newsprint dark:bg-volt dark:text-pitch font-semibold'
                    : 'text-zinc-700 dark:text-zinc-300 hover:bg-pitch/5 dark:hover:bg-white/5'
                }`}
              >
                <span className="opacity-60">{item.num}</span>
                <span>{item.label}</span>
                {item.id === 'archive' && (
                  <span
                    className={`ml-1 px-1.5 py-0.5 text-[10px] font-bold ${
                      active
                        ? 'bg-newsprint/20 dark:bg-pitch/20'
                        : 'bg-pitch/10 dark:bg-white/10'
                    }`}
                  >
                    {archiveCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Right Utility Controls */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onOpenConnectModal}
            className={`hidden sm:flex items-center gap-2 px-3 py-1.5 border-[1.5px] font-mono text-[11px] uppercase tracking-wider transition-colors ${
              isConnected
                ? 'border-pitch dark:border-volt bg-volt/30 dark:bg-volt/15 text-pitch dark:text-volt font-semibold'
                : 'border-pitch dark:border-hairline bg-white dark:bg-slatecard text-zinc-700 dark:text-zinc-300 hover:border-signal dark:hover:border-volt'
            }`}
            title="Connect Google OAuth for direct YouTube library saving"
          >
            {isConnected ? (
              <>
                <UserCheck className="w-3.5 h-3.5" />
                <span>{authStatus?.google.account_name || 'YT Connected'}</span>
              </>
            ) : (
              <>
                <UserX className="w-3.5 h-3.5" />
                <span>Guest Mode</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={onToggleTheme}
            aria-label="Toggle dark and light mode"
            className="w-9 h-9 border-[1.5px] border-pitch dark:border-hairline bg-white dark:bg-slatecard flex items-center justify-center hover:bg-pitch hover:text-newsprint dark:hover:bg-volt dark:hover:text-pitch transition-colors"
          >
            {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>

          <button
            type="button"
            onClick={() => setMobileOpen((v) => !v)}
            aria-label="Toggle navigation menu"
            className="md:hidden w-9 h-9 border-[1.5px] border-pitch dark:border-hairline bg-white dark:bg-slatecard flex items-center justify-center"
          >
            {mobileOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="md:hidden border-t-[1.5px] border-pitch dark:border-hairline bg-newsprint dark:bg-pitch">
          <div className="divide-y divide-pitch/20 dark:divide-hairline">
            {NAV_ITEMS.map((item) => {
              const active = currentPage === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleNav(item.id)}
                  className={`w-full px-5 py-4 flex items-center justify-between font-mono text-xs uppercase tracking-wider ${
                    active
                      ? 'bg-pitch text-newsprint dark:bg-volt dark:text-pitch font-semibold'
                      : 'text-pitch dark:text-chalk'
                  }`}
                >
                  <span>
                    {item.num} // {item.label}
                  </span>
                  {item.id === 'archive' && <span>[{archiveCount}]</span>}
                </button>
              );
            })}
            <div className="p-4 flex items-center justify-between">
              <span className="font-mono text-xs uppercase text-zinc-600 dark:text-zinc-400">
                Output Mode
              </span>
              <button
                type="button"
                onClick={() => {
                  setMobileOpen(false);
                  onOpenConnectModal();
                }}
                className="px-3 py-1.5 border-[1.5px] border-pitch dark:border-volt font-mono text-xs uppercase"
              >
                {isConnected ? 'YT Connected' : 'Guest Mode'}
              </button>
            </div>
          </div>
        </div>
      )}
    </header>
  );
};
