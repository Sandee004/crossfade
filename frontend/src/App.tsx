import React, { useCallback, useEffect, useState } from 'react';
import { getAuthStatus, listArchiveJobs, logoutGoogle } from './api/client';
import { ConnectGoogleModal } from './components/ConnectGoogleModal';
import { Footer } from './components/Footer';
import { Header } from './components/Header';
import { ArchivePage } from './pages/ArchivePage';
import { EnginePage } from './pages/EnginePage';
import { HomePage } from './pages/HomePage';
import { StudioPage } from './pages/StudioPage';
import type { AuthStatusResponse, InputMode, JobDetailResponse, PageRoute } from './types/crossfade';

export const App: React.FC = () => {
  const [darkMode, setDarkMode] = useState<boolean>(true);
  const [currentPage, setCurrentPage] = useState<PageRoute>('home');
  const [studioMode, setStudioMode] = useState<InputMode>('screenshot');
  const [authStatus, setAuthStatus] = useState<AuthStatusResponse | null>(null);
  const [archiveJobs, setArchiveJobs] = useState<JobDetailResponse[]>([]);
  const [selectedJobId, setSelectedJobId] = useState<string | null>(null);
  const [connectModalOpen, setConnectModalOpen] = useState<boolean>(false);
  const [authNotice, setAuthNotice] = useState<string | null>(null);

  const refreshAuthStatus = useCallback(async () => {
    try {
      const status = await getAuthStatus();
      setAuthStatus(status);
    } catch {
      // backend may be offline during static preview
    }
  }, []);

  const refreshArchive = useCallback(async () => {
    try {
      const jobs = await listArchiveJobs(40);
      setArchiveJobs(jobs);
    } catch {
      // ignore if backend unreachable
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
    refreshArchive();

    const params = new URLSearchParams(window.location.search);
    const connected = params.get('connected');
    const authError = params.get('auth_error');

    if (connected === 'google') {
      setCurrentPage('studio');
    }
    if (authError) {
      setAuthNotice(`Google OAuth did not complete (${authError}).`);
      setConnectModalOpen(true);
    }
    if (connected || authError) {
      params.delete('connected');
      params.delete('auth_error');
      const nextSearch = params.toString();
      const nextUrl = `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ''}${window.location.hash}`;
      window.history.replaceState({}, '', nextUrl);
    }
  }, [refreshAuthStatus, refreshArchive]);

  const handleLaunchStudio = (mode: InputMode) => {
    setSelectedJobId(null);
    setStudioMode(mode);
    setCurrentPage('studio');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleOpenJobInStudio = (jobId: string) => {
    setSelectedJobId(jobId);
    setCurrentPage('studio');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleDisconnect = async () => {
    await logoutGoogle();
    await refreshAuthStatus();
  };

  const handleOpenConnectModal = (notice?: string) => {
    setAuthNotice(notice ?? null);
    setConnectModalOpen(true);
  };

  return (
    <div
      className={`min-h-screen w-full overflow-x-hidden flex flex-col transition-colors duration-200 ${
        darkMode
          ? 'bg-pitch text-chalk swiss-grid-dark'
          : 'bg-newsprint text-pitch swiss-grid-light'
      }`}
    >
      <Header
        currentPage={currentPage}
        onNavigate={setCurrentPage}
        darkMode={darkMode}
        onToggleTheme={() => setDarkMode((prev) => !prev)}
        authStatus={authStatus}
        onOpenConnectModal={() => handleOpenConnectModal()}
        archiveCount={archiveJobs.length}
      />

      <main className="flex-1 w-full min-w-0">
        {currentPage === 'home' && (
          <HomePage onLaunchStudio={handleLaunchStudio} onNavigate={setCurrentPage} />
        )}
        {currentPage === 'studio' && (
          <StudioPage
            initialMode={studioMode}
            authStatus={authStatus}
            onOpenConnectModal={handleOpenConnectModal}
            onJobUpdated={refreshArchive}
            selectedJobId={selectedJobId}
            onClearSelectedJob={() => setSelectedJobId(null)}
          />
        )}
        {currentPage === 'archive' && (
          <ArchivePage
            jobs={archiveJobs}
            onStartNew={handleLaunchStudio}
            onOpenJobInStudio={handleOpenJobInStudio}
          />
        )}
        {currentPage === 'engine' && <EnginePage />}
      </main>

      <Footer onNavigate={setCurrentPage} onLaunchStudio={handleLaunchStudio} />

      <ConnectGoogleModal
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
