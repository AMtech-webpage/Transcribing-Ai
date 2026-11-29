import { Loader2 } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useState } from 'react';
import { WorkspaceShell } from './components/layout/WorkspaceShell';
import { DEFAULT_SETTINGS } from './config/whisperx';
import { AuthProvider, useAuth } from './context/AuthContext';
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
  const { user, loading, isRecoveryMode } = useAuth();
  const [route, setRoute] = useState<AppRoute>('landing');
  const [authRedirectReason, setAuthRedirectReason] = useState<string | null>(null);
  const [settings, setSettings] = useState<WhisperXSettings>(DEFAULT_SETTINGS);

  useEffect(() => {
    if (isRecoveryMode) {
      setRoute('reset-password');
    }
  }, [isRecoveryMode]);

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

  if (loading) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#09090F] text-white">
        <Loader2 className="h-6 w-6 animate-spin text-[#FF2D55]" aria-hidden="true" />
        <p className="mt-3 text-xs text-[#A1A1AA]">Restoring session...</p>
      </div>
    );
  }

  // Enforce protected routes: unauthenticated users never see private workspace pages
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
    // Redirect already-signed-in users away from login/signup unless resetting password
    if (user && effectiveRoute !== 'reset-password') {
      return (
        <WorkspaceShell currentRoute="dashboard" onNavigate={navigate}>
          <DashboardPage onNavigate={navigate} />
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
        return <DashboardPage onNavigate={navigate} />;
      case 'record':
        return <RecordingWorkspacePage onNavigate={navigate} />;
      case 'upload':
        return <AudioUploadPage onNavigate={navigate} />;
      case 'editor':
        return <TranscriptEditorPage onNavigate={navigate} />;
      case 'library':
        return <TranscriptLibraryPage onNavigate={navigate} />;
      case 'assistant':
        return <StudyAssistantPage onNavigate={navigate} />;
      case 'settings':
        return <SettingsPage settings={settings} onSaveSettings={setSettings} />;
      case 'profile':
        return <ProfilePage onNavigate={navigate} />;
      default:
        return <DashboardPage onNavigate={navigate} />;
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
    <AuthProvider>
      <WhisperXRouter />
    </AuthProvider>
  );
}
