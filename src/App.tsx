import { Loader2 } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useState } from 'react';
import { WorkspaceShell } from './components/layout/WorkspaceShell';
import { DEFAULT_SETTINGS } from './config/whisperx';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ThemeProvider } from './context/ThemeContext';
import { AudioUploadPage } from './pages/AudioUploadPage';
import { AuthPage } from './pages/AuthPage';
import { DashboardPage } from './pages/DashboardPage';
import { LandingPage } from './pages/LandingPage';
import { ProfilePage } from './pages/ProfilePage';
import { RecordingWorkspacePage } from './pages/RecordingWorkspacePage';
import { SettingsPage } from './pages/SettingsPage';
import { StudyAssistantPage } from './pages/StudyAssistantPage';
import { TranscriptEditorPage } from './pages/TranscriptEditorPage';
import { TranscriptLibraryPage } from './pages/TranscriptLibraryPage';
import type { AppRoute, WhisperXSettings } from './types/whisperx';

const PROTECTED_ROUTES = new Set<AppRoute>([
  'dashboard',
  'record',
  'upload',
  'editor',
  'library',
  'assistant',
  'settings',
  'profile',
]);

function WhisperXRouter() {
  const { user, loading, isRecoveryMode, callbackStatus, clearCallbackState } = useAuth();
  const [route, setRoute] = useState<AppRoute>('landing');
  const [selectedTranscriptId, setSelectedTranscriptId] = useState<string | null>(null);
  const [authRedirectReason, setAuthRedirectReason] = useState<string | null>(null);
  const [settings, setSettings] = useState<WhisperXSettings>(DEFAULT_SETTINGS);

  useEffect(() => {
    if (isRecoveryMode) {
      setRoute('reset-password');
      return;
    }

    if (callbackStatus === 'verified' && user) {
      setAuthRedirectReason(null);
      setRoute('dashboard');
      clearCallbackState();
      return;
    }

    if (callbackStatus === 'error') {
      setRoute('login');
    }
  }, [isRecoveryMode, callbackStatus, user, clearCallbackState]);

  const navigate = (nextRoute: AppRoute) => {
    if (PROTECTED_ROUTES.has(nextRoute) && !user) {
      setAuthRedirectReason('Please sign in to access your WHISPERX workspace.');
      setRoute('login');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    setAuthRedirectReason(null);
    setRoute(nextRoute);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const openTranscript = (transcriptId: string, targetRoute: AppRoute = 'editor') => {
    setSelectedTranscriptId(transcriptId);
    navigate(targetRoute);
  };

  if (loading || callbackStatus === 'verifying') {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#09090F] text-white">
        <Loader2 className="h-6 w-6 animate-spin text-[#FF2D55]" aria-hidden="true" />
        <p className="mt-3 text-xs text-[#A1A1AA]">
          {callbackStatus === 'verifying'
            ? 'Verifying your email and restoring session...'
            : 'Restoring session...'}
        </p>
      </div>
    );
  }

  const effectiveRoute: AppRoute =
    PROTECTED_ROUTES.has(route) && !user ? 'login' : route;

  if (effectiveRoute === 'landing') {
    return <LandingPage isAuthenticated={Boolean(user)} onNavigate={navigate} />;
  }

  if (
    effectiveRoute === 'login' ||
    effectiveRoute === 'signup' ||
    effectiveRoute === 'forgot-password' ||
    effectiveRoute === 'reset-password'
  ) {
    if (user && effectiveRoute !== 'reset-password') {
      return (
        <WorkspaceShell currentRoute="dashboard" onNavigate={navigate}>
          <DashboardPage onNavigate={navigate} onOpenTranscript={openTranscript} />
        </WorkspaceShell>
      );
    }

    return (
      <AuthPage
        mode={effectiveRoute}
        redirectReason={
          PROTECTED_ROUTES.has(route) && !user
            ? authRedirectReason ?? 'Please sign in to access your WHISPERX workspace.'
            : null
        }
        onNavigate={navigate}
      />
    );
  }

  const renderWorkspacePage = () => {
    switch (effectiveRoute) {
      case 'dashboard':
        return <DashboardPage onNavigate={navigate} onOpenTranscript={openTranscript} />;
      case 'record':
        return (
          <RecordingWorkspacePage
            settings={settings}
            onNavigate={navigate}
            onOpenTranscript={openTranscript}
          />
        );
      case 'upload':
        return (
          <AudioUploadPage
            settings={settings}
            onNavigate={navigate}
            onOpenTranscript={openTranscript}
          />
        );
      case 'editor':
        return (
          <TranscriptEditorPage
            selectedTranscriptId={selectedTranscriptId}
            onSelectTranscript={setSelectedTranscriptId}
            onNavigate={navigate}
            onOpenStudyAssistant={(id) => openTranscript(id, 'assistant')}
          />
        );
      case 'library':
        return (
          <TranscriptLibraryPage
            onNavigate={navigate}
            onOpenTranscript={openTranscript}
          />
        );
      case 'assistant':
        return (
          <StudyAssistantPage
            selectedTranscriptId={selectedTranscriptId}
            onSelectTranscript={setSelectedTranscriptId}
            onNavigate={navigate}
          />
        );
      case 'settings':
        return <SettingsPage settings={settings} onSaveSettings={setSettings} />;
      case 'profile':
        return <ProfilePage onNavigate={navigate} />;
      default:
        return <DashboardPage onNavigate={navigate} onOpenTranscript={openTranscript} />;
    }
  };

  return (
    <WorkspaceShell currentRoute={effectiveRoute} onNavigate={navigate}>
      <AnimatePresence mode="wait">
        <motion.div
          key={effectiveRoute}
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -4 }}
          transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
        >
          {renderWorkspacePage()}
        </motion.div>
      </AnimatePresence>
    </WorkspaceShell>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <WhisperXRouter />
      </AuthProvider>
    </ThemeProvider>
  );
}
