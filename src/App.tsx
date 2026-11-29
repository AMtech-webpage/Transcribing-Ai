import { AnimatePresence, motion } from 'motion/react';
import { useState } from 'react';
import { WorkspaceShell } from './components/layout/WorkspaceShell';
import { DEFAULT_SETTINGS } from './config/whisperx';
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

export default function App() {
  const [route, setRoute] = useState<AppRoute>('landing');
  const [settings, setSettings] = useState<WhisperXSettings>(DEFAULT_SETTINGS);

  const navigate = (nextRoute: AppRoute) => {
    setRoute(nextRoute);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  if (route === 'landing') {
    return <LandingPage onNavigate={navigate} />;
  }

  if (route === 'auth') {
    return <AuthPage onNavigate={navigate} />;
  }

  const renderWorkspacePage = () => {
    switch (route) {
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
    <WorkspaceShell currentRoute={route} onNavigate={navigate}>
      <AnimatePresence mode="wait">
        <motion.div
          key={route}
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
