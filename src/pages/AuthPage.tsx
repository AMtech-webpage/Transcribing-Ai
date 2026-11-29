import { AlertCircle, ArrowLeft, Lock, Mail, User } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { getEnvironmentReadiness } from '../config/whisperx';
import type { AppRoute } from '../types/whisperx';

interface AuthPageProps {
  onNavigate: (route: AppRoute) => void;
}

export function AuthPage({ onNavigate }: AuthPageProps) {
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const envStatus = getEnvironmentReadiness();

  const handleSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setErrorMessage(null);

    if (mode === 'signup' && fullName.trim().length < 2) {
      setErrorMessage('Please enter your full name (at least 2 characters).');
      return;
    }

    if (!email.includes('@') || !email.includes('.')) {
      setErrorMessage('Please enter a valid email address.');
      return;
    }

    if (password.length < 8) {
      setErrorMessage('Password must be at least 8 characters long.');
      return;
    }

    // Honest Phase 1 feedback: never fabricate a fake login session before Phase 4 Supabase Auth
    setErrorMessage(
      envStatus.supabaseConfigured
        ? 'Supabase credentials detected. Live Authentication & RLS session binding will be wired in Phase 4.'
        : 'Supabase Authentication is scheduled for Phase 4. Configure VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in .env.local before Phase 4.'
    );
  };

  return (
    <div className="flex min-h-screen flex-col justify-between bg-[#09090F] px-6 py-8 text-white">
      <div className="mx-auto flex w-full max-w-[1200px] items-center justify-between">
        <button
          type="button"
          onClick={() => onNavigate('landing')}
          className="font-display text-xl font-bold tracking-tight text-white cursor-pointer"
        >
          WHISPERX
        </button>

        <button
          type="button"
          onClick={() => onNavigate('dashboard')}
          className="inline-flex items-center gap-2 text-sm font-medium text-[#A1A1AA] hover:text-white transition-colors cursor-pointer"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Return to Workspace</span>
        </button>
      </div>

      <div className="mx-auto my-12 w-full max-w-[440px]">
        <div className="rounded-xl border border-white/10 bg-[#191923] p-8">
          <div className="border-b border-white/8 pb-6">
            <p className="text-xs font-medium text-[#FF2D55]">Supabase Authentication</p>
            <h1 className="mt-1.5 font-display text-2xl font-bold tracking-tight text-white">
              {mode === 'login' ? 'Sign in to WHISPERX' : 'Create your account'}
            </h1>
            <p className="mt-1.5 text-xs leading-relaxed text-[#A1A1AA]">
              Private recordings, transcripts, and study notes are isolated per account using
              PostgreSQL Row Level Security.
            </p>

            {/* Segmented Mode Switcher */}
            <div className="mt-5 grid grid-cols-2 gap-1 rounded-lg bg-[#14141D] p-1">
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setErrorMessage(null);
                }}
                className={`rounded-md py-2 text-xs font-semibold transition-colors cursor-pointer ${
                  mode === 'login'
                    ? 'bg-[#191923] text-white border border-white/10'
                    : 'text-[#A1A1AA] hover:text-white'
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('signup');
                  setErrorMessage(null);
                }}
                className={`rounded-md py-2 text-xs font-semibold transition-colors cursor-pointer ${
                  mode === 'signup'
                    ? 'bg-[#191923] text-white border border-white/10'
                    : 'text-[#A1A1AA] hover:text-white'
                }`}
              >
                Create Account
              </button>
            </div>
          </div>

          <form onSubmit={handleSubmit} className="mt-6 space-y-4" noValidate>
            {mode === 'signup' && (
              <div>
                <label htmlFor="auth-full-name" className="block text-xs font-medium text-white">
                  Full Name
                </label>
                <div className="relative mt-1.5">
                  <User
                    className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#A1A1AA]"
                    aria-hidden="true"
                  />
                  <input
                    id="auth-full-name"
                    type="text"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Ada Lovelace"
                    autoComplete="name"
                    className="w-full rounded-lg border border-white/10 bg-[#14141D] py-2.5 pl-10 pr-3 text-sm text-white placeholder-[#A1A1AA]/50 focus:border-[#FF2D55] focus:outline-none"
                  />
                </div>
              </div>
            )}

            <div>
              <label htmlFor="auth-email" className="block text-xs font-medium text-white">
                Email Address
              </label>
              <div className="relative mt-1.5">
                <Mail
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#A1A1AA]"
                  aria-hidden="true"
                />
                <input
                  id="auth-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="student@university.edu"
                  autoComplete="email"
                  className="w-full rounded-lg border border-white/10 bg-[#14141D] py-2.5 pl-10 pr-3 text-sm text-white placeholder-[#A1A1AA]/50 focus:border-[#FF2D55] focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label htmlFor="auth-password" className="block text-xs font-medium text-white">
                Password
              </label>
              <div className="relative mt-1.5">
                <Lock
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#A1A1AA]"
                  aria-hidden="true"
                />
                <input
                  id="auth-password"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Minimum 8 characters"
                  autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                  className="w-full rounded-lg border border-white/10 bg-[#14141D] py-2.5 pl-10 pr-3 text-sm text-white placeholder-[#A1A1AA]/50 focus:border-[#FF2D55] focus:outline-none"
                />
              </div>
            </div>

            {errorMessage && (
              <div
                role="alert"
                className="flex items-start gap-2.5 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-xs leading-relaxed text-amber-200"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" aria-hidden="true" />
                <span>{errorMessage}</span>
              </div>
            )}

            <button
              type="submit"
              className="w-full rounded-lg bg-[#FF2D55] px-4 py-2.5 text-sm font-semibold text-white transition-colors duration-150 hover:bg-[#E02448] cursor-pointer"
            >
              {mode === 'login' ? 'Sign In' : 'Create Account'}
            </button>
          </form>

          <div className="mt-6 border-t border-white/8 pt-4 text-center">
            <button
              type="button"
              onClick={() => onNavigate('dashboard')}
              className="text-xs font-medium text-[#A1A1AA] hover:text-white transition-colors cursor-pointer"
            >
              Continue exploring Phase 1 Dashboard
            </button>
          </div>
        </div>
      </div>

      <div className="mx-auto w-full max-w-[1200px] text-center text-xs text-[#A1A1AA]">
        WHISPERX · Every Word Matters.
      </div>
    </div>
  );
}
