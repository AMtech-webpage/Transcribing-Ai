import {
  BookOpen,
  FileAudio,
  FileText,
  Home,
  LayoutDashboard,
  Library,
  LogOut,
  Menu,
  Mic,
  Settings,
  User,
  X,
} from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { useAuth } from '../../context/AuthContext';
import { ThemeToggle } from '../ui/ThemeToggle';
import type { AppRoute } from '../../types/whisperx';

interface WorkspaceShellProps {
  currentRoute: AppRoute;
  onNavigate: (route: AppRoute) => void;
  children: ReactNode;
}

interface NavItem {
  route: AppRoute;
  label: string;
  icon: typeof LayoutDashboard;
}

const PRIMARY_NAV: NavItem[] = [
  { route: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { route: 'record', label: 'Record Lecture', icon: Mic },
  { route: 'upload', label: 'Upload Audio', icon: FileAudio },
  { route: 'editor', label: 'Transcript Editor', icon: FileText },
  { route: 'library', label: 'Transcript Library', icon: Library },
  { route: 'assistant', label: 'Study Assistant', icon: BookOpen },
];

const SECONDARY_NAV: NavItem[] = [
  { route: 'settings', label: 'Settings', icon: Settings },
  { route: 'profile', label: 'Profile', icon: User },
];

const ROUTE_TITLES: Record<AppRoute, string> = {
  landing: 'Home',
  login: 'Sign In',
  signup: 'Create Account',
  'forgot-password': 'Forgot Password',
  'reset-password': 'Reset Password',
  dashboard: 'Dashboard',
  record: 'Recording Workspace',
  upload: 'Audio Upload',
  editor: 'Transcript Editor',
  library: 'Transcript Library',
  assistant: 'AI Study Assistant',
  settings: 'Settings',
  profile: 'User Profile',
};

export function WorkspaceShell({ currentRoute, onNavigate, children }: WorkspaceShellProps) {
  const { user, signOut } = useAuth();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  const displayName =
    (user?.user_metadata?.full_name as string | undefined)?.trim() ||
    user?.email?.split('@')[0] ||
    'Account';

  const handleSelect = (route: AppRoute) => {
    setSidebarOpen(false);
    onNavigate(route);
  };

  const handleLogout = async () => {
    setSigningOut(true);
    await signOut();
    setSigningOut(false);
    setSidebarOpen(false);
    onNavigate('landing');
  };

  const renderNavButton = (item: NavItem) => {
    const Icon = item.icon;
    const isActive = currentRoute === item.route;

    return (
      <button
        key={item.route}
        type="button"
        onClick={() => handleSelect(item.route)}
        className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors duration-150 whitespace-nowrap cursor-pointer ${
          isActive
            ? 'bg-[#191923] text-white border border-white/10'
            : 'text-[#A1A1AA] border border-transparent hover:bg-[#191923]/60 hover:text-white'
        }`}
      >
        <Icon
          className={`h-4 w-4 shrink-0 ${isActive ? 'text-[#FF2D55]' : 'text-[#A1A1AA]'}`}
          aria-hidden="true"
        />
        <span className="truncate">{item.label}</span>
      </button>
    );
  };

  return (
    <div className="flex min-h-screen bg-[#09090F] text-white">
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/60 backdrop-blur-xs lg:hidden"
          onClick={() => setSidebarOpen(false)}
          aria-hidden="true"
        />
      )}

      <aside
        aria-label="Workspace navigation"
        className={`fixed inset-y-0 left-0 z-50 flex w-[260px] flex-col border-r border-white/8 bg-[#14141D] transition-transform duration-200 lg:static lg:translate-x-0 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex h-16 items-center justify-between border-b border-white/8 px-5">
          <button
            type="button"
            onClick={() => handleSelect('landing')}
            className="font-display text-lg font-bold tracking-tight text-white whitespace-nowrap cursor-pointer"
          >
            WHISPERX
          </button>
          <button
            type="button"
            aria-label="Close sidebar"
            onClick={() => setSidebarOpen(false)}
            className="rounded-lg p-1.5 text-[#A1A1AA] hover:text-white lg:hidden cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex flex-1 flex-col justify-between overflow-y-auto px-3 py-5">
          <div className="space-y-1">{PRIMARY_NAV.map(renderNavButton)}</div>

          <div className="space-y-4 pt-6 border-t border-white/8">
            <div className="space-y-1">{SECONDARY_NAV.map(renderNavButton)}</div>

            <div className="space-y-2 pt-3 border-t border-white/8">
              <div className="px-3 py-1">
                <p className="truncate text-xs font-semibold text-white">{displayName}</p>
                {user?.email && (
                  <p className="truncate text-[11px] text-[#A1A1AA]">{user.email}</p>
                )}
              </div>

              <button
                type="button"
                onClick={() => handleSelect('landing')}
                className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-[#A1A1AA] transition-colors hover:bg-[#191923]/60 hover:text-white whitespace-nowrap cursor-pointer"
              >
                <Home className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Home</span>
              </button>

              <button
                type="button"
                disabled={signingOut}
                onClick={handleLogout}
                className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-[#A1A1AA] transition-colors hover:bg-[#191923]/60 hover:text-white disabled:opacity-60 whitespace-nowrap cursor-pointer"
              >
                <LogOut className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{signingOut ? 'Signing Out...' : 'Sign Out'}</span>
              </button>
            </div>
          </div>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-4 border-b border-white/8 bg-[#09090F]/85 px-6 backdrop-blur-xl">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              aria-label="Open navigation sidebar"
              onClick={() => setSidebarOpen(true)}
              className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-white/10 bg-[#14141D] text-white lg:hidden shrink-0 cursor-pointer"
            >
              <Menu className="h-5 w-5" />
            </button>

            <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-sm min-w-0">
              <button
                type="button"
                onClick={() => handleSelect('dashboard')}
                className="text-[#A1A1AA] hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Workspace
              </button>
              <span className="text-[#A1A1AA]/50" aria-hidden="true">
                /
              </span>
              <span className="font-medium text-white truncate">
                {ROUTE_TITLES[currentRoute]}
              </span>
            </nav>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <ThemeToggle compact className="sm:hidden" />
            <ThemeToggle className="hidden sm:inline-flex" />
            <button
              type="button"
              onClick={() => handleSelect('record')}
              className="inline-flex items-center gap-2 rounded-lg bg-[#FF2D55] px-4 py-2 text-sm font-semibold text-white transition-colors duration-150 hover:bg-[#E02448] whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Mic className="h-4 w-4" aria-hidden="true" />
              <span>Start Recording</span>
            </button>
          </div>
        </header>

        <main className="flex-1 px-6 py-8 lg:px-10">
          <div className="mx-auto max-w-[1200px]">{children}</div>
        </main>
      </div>
    </div>
  );
}
