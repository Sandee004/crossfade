import React, { useCallback, useEffect, useState } from 'react';
import { Navbar } from './components/Navbar';
import { ConverterCard } from './components/ConverterCard';
import { HowItWorks } from './components/HowItWorks';
import { Footer } from './components/Footer';
import { ConnectAccountModal } from './components/ConnectAccountModal';
import { getAuthStatus, logoutAuth } from './api';
import type { AuthStatusResponse } from './types';

export const App: React.FC = () => {
  const [darkMode, setDarkMode] = useState<boolean>(true);
  const [authStatus, setAuthStatus] = useState<AuthStatusResponse | null>(null);
  const [connectModalOpen, setConnectModalOpen] = useState<boolean>(false);
  const [authNotice, setAuthNotice] = useState<string | null>(null);

  const refreshAuthStatus = useCallback(async () => {
    try {
      const status = await getAuthStatus();
      setAuthStatus(status);
    } catch {
      // Backend might be starting up; keep null status gracefully
    }
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [darkMode]);

  useEffect(() => {
    refreshAuthStatus();

    const params = new URLSearchParams(window.location.search);
    const connected = params.get('connected');
    const authError = params.get('auth_error');
    if (authError) {
      setAuthNotice(`OAuth connection did not complete (${authError}).`);
      setConnectModalOpen(true);
    }
    if (connected || authError) {
      params.delete('connected');
      params.delete('auth_error');
      const nextSearch = params.toString();
      const nextUrl = `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ''}${window.location.hash}`;
      window.history.replaceState({}, '', nextUrl);
    }
  }, [refreshAuthStatus]);

  const handleDisconnect = async (provider: 'google' | 'spotify') => {
    await logoutAuth(provider);
    await refreshAuthStatus();
  };

  const handleOpenConnectModal = (notice?: string) => {
    setAuthNotice(notice ?? null);
    setConnectModalOpen(true);
  };

  return (
    <div
      id="top"
      className={`min-h-screen flex flex-col transition-colors duration-300 ${
        darkMode ? 'bg-obsidian text-[#F4F2EC] bg-grid-pattern' : 'bg-[#F7F7F5] text-[#111114] light-grid-pattern'
      }`}
    >
      <Navbar
        darkMode={darkMode}
        onToggleTheme={() => setDarkMode((prev) => !prev)}
        authStatus={authStatus}
        onOpenConnectModal={() => handleOpenConnectModal()}
      />

      <main className="flex-1">
        {/* Hero + Live Morphing Converter */}
        <section id="converter" className="pt-14 pb-24 px-5">
          <div className="max-w-4xl mx-auto text-center space-y-5 mb-12">
            <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full border border-black/[0.08] dark:border-zinc-800 bg-white dark:bg-graphite/80 shadow-xs dark:shadow-none text-xs font-mono text-zinc-700 dark:text-zinc-300">
              <span className="w-1.5 h-1.5 rounded-full bg-amber-500 dark:bg-brass" />
              <span>BI-DIRECTIONAL PLAYLIST ENGINE</span>
            </div>

            <h1 className="font-display text-4xl sm:text-6xl font-bold tracking-tight leading-[1.05]">
              Move playlists between Spotify and YouTube without the friction.
            </h1>

            <p className="text-sm sm:text-base text-zinc-600 dark:text-zinc-400 max-w-xl mx-auto leading-relaxed">
              Paste a link, watch every track resolve in real time, and ship straight to your library—or grab an
              instant-play link as a guest.
            </p>
          </div>

          <ConverterCard
            authStatus={authStatus}
            onConnectAccount={handleOpenConnectModal}
          />
        </section>

        <HowItWorks />
      </main>

      <Footer />

      <ConnectAccountModal
        open={connectModalOpen}
        onClose={() => setConnectModalOpen(false)}
        authStatus={authStatus}
        onDisconnect={handleDisconnect}
        notice={authNotice}
      />
    </div>
  );
};

export default App;
