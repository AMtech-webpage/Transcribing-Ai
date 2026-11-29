import { Menu, X } from 'lucide-react';
import { useState } from 'react';
import { ThemeToggle } from '../ui/ThemeToggle';
import type { AppRoute } from '../../types/whisperx';

interface LandingHeaderProps {
  isAuthenticated: boolean;
  onNavigate: (route: AppRoute) => void;
}

export function LandingHeader({ isAuthenticated, onNavigate }: LandingHeaderProps) {
  const [mobileOpen, setMobileOpen] = useState(false);

  const handleSectionScroll = (sectionId: string) => {
    setMobileOpen(false);
    const el = document.getElementById(sectionId);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth' });
    }
  };

  return (
    <header className="sticky top-0 z-40 border-b border-white/8 bg-[#09090F]/85 backdrop-blur-xl">
      <div className="mx-auto flex max-w-[1200px] items-center justify-between gap-8 px-6 py-4">
        {/* Zone 1: Single text element wordmark */}
        <a
          href="#top"
          onClick={(e) => {
            e.preventDefault();
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          className="font-display text-xl font-bold tracking-tight text-white whitespace-nowrap shrink-0"
        >
          WHISPERX
        </a>

        {/* Zone 2: 4 concise single-line nav links */}
        <nav
          aria-label="Primary navigation"
          className="hidden md:flex items-center gap-8 text-sm font-medium text-[#A1A1AA]"
        >
          <a
            href="#capabilities"
            onClick={(e) => {
              e.preventDefault();
              handleSectionScroll('capabilities');
            }}
            className="transition-colors duration-150 hover:text-white whitespace-nowrap shrink-0"
          >
            Features
          </a>
          <a
            href="#study-workspace"
            onClick={(e) => {
              e.preventDefault();
              handleSectionScroll('study-workspace');
            }}
            className="transition-colors duration-150 hover:text-white whitespace-nowrap shrink-0"
          >
            Study Tools
          </a>
          <a
            href="#how-it-works"
            onClick={(e) => {
              e.preventDefault();
              handleSectionScroll('how-it-works');
            }}
            className="transition-colors duration-150 hover:text-white whitespace-nowrap shrink-0"
          >
            How It Works
          </a>
          <button
            type="button"
            onClick={() => onNavigate(isAuthenticated ? 'dashboard' : 'login')}
            className="transition-colors duration-150 hover:text-white whitespace-nowrap shrink-0 cursor-pointer"
          >
            {isAuthenticated ? 'Dashboard' : 'Sign In'}
          </button>
        </nav>

        {/* Zone 3: Theme toggle + primary action */}
        <div className="flex items-center gap-3 shrink-0">
          <ThemeToggle compact />
          <button
            type="button"
            onClick={() => onNavigate(isAuthenticated ? 'dashboard' : 'signup')}
            className="hidden sm:inline-flex items-center justify-center rounded-lg bg-[#FF2D55] px-4 py-2 text-sm font-semibold text-white transition-colors duration-150 hover:bg-[#E02448] whitespace-nowrap shrink-0 cursor-pointer"
          >
            {isAuthenticated ? 'Open Dashboard' : 'Get Started'}
          </button>
          <button
            type="button"
            aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={mobileOpen}
            onClick={() => setMobileOpen((prev) => !prev)}
            className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-white/10 bg-[#14141D] text-white md:hidden cursor-pointer"
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {/* Mobile navigation drawer */}
      {mobileOpen && (
        <div className="border-t border-white/8 bg-[#14141D] px-6 py-4 md:hidden">
          <nav className="flex flex-col gap-3 text-sm font-medium text-[#A1A1AA]">
            <button
              type="button"
              onClick={() => handleSectionScroll('capabilities')}
              className="py-2 text-left transition-colors hover:text-white cursor-pointer"
            >
              Features
            </button>
            <button
              type="button"
              onClick={() => handleSectionScroll('study-workspace')}
              className="py-2 text-left transition-colors hover:text-white cursor-pointer"
            >
              Study Tools
            </button>
            <button
              type="button"
              onClick={() => handleSectionScroll('how-it-works')}
              className="py-2 text-left transition-colors hover:text-white cursor-pointer"
            >
              How It Works
            </button>
            <button
              type="button"
              onClick={() => {
                setMobileOpen(false);
                onNavigate(isAuthenticated ? 'dashboard' : 'login');
              }}
              className="py-2 text-left transition-colors hover:text-white cursor-pointer"
            >
              {isAuthenticated ? 'Dashboard' : 'Sign In'}
            </button>
            <button
              type="button"
              onClick={() => {
                setMobileOpen(false);
                onNavigate(isAuthenticated ? 'dashboard' : 'signup');
              }}
              className="mt-2 w-full rounded-lg bg-[#FF2D55] px-4 py-2.5 text-center text-sm font-semibold text-white transition-colors hover:bg-[#E02448] cursor-pointer"
            >
              {isAuthenticated ? 'Open Dashboard' : 'Get Started'}
            </button>
          </nav>
        </div>
      )}
    </header>
  );
}
