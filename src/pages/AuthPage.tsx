import { AlertCircle, ArrowLeft, CheckCircle2, Loader2, Lock, Mail, RefreshCw, User } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { ThemeToggle } from '../components/ui/ThemeToggle';
import { useAuth } from '../context/AuthContext';
import type { AppRoute } from '../types/whisperx';

export type AuthViewMode = 'login' | 'signup' | 'forgot-password' | 'reset-password';

interface AuthPageProps {
  mode: AuthViewMode;
  redirectReason?: string | null;
  onNavigate: (route: AppRoute) => void;
}

export function AuthPage({ mode, redirectReason, onNavigate }: AuthPageProps) {
  const {
    signIn,
    signUp,
    resendVerificationEmail,
    requestPasswordReset,
    updatePassword,
    isConfigured,
    callbackError,
    clearCallbackState,
    clearRecoveryMode,
  } = useAuth();

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [rememberSession, setRememberSession] = useState(true);

  const [submitting, setSubmitting] = useState(false);
  const [resending, setResending] = useState(false);
  const [canResendConfirmation, setCanResendConfirmation] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  useEffect(() => {
    if (callbackError) {
      setErrorMessage(callbackError);
      setSuccessMessage(null);
    }
  }, [callbackError]);

  const switchMode = (nextRoute: AuthViewMode) => {
    setErrorMessage(null);
    setSuccessMessage(null);
    setCanResendConfirmation(false);
    clearCallbackState();
    if (mode === 'reset-password' && nextRoute !== 'reset-password') {
      clearRecoveryMode();
    }
    onNavigate(nextRoute);
  };

  const validateEmail = (value: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());

  const handleResendVerification = async () => {
    if (!validateEmail(email)) {
      setErrorMessage('Enter your email address above so we can resend your confirmation link.');
      return;
    }

    setResending(true);
    setErrorMessage(null);
    const result = await resendVerificationEmail(email);
    setResending(false);

    if (result.error) {
      setErrorMessage(result.error);
      return;
    }

    setSuccessMessage(
      `A new confirmation link has been sent to ${email.trim()}. Check your inbox and spam folder.`
    );
  };

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setErrorMessage(null);
    setSuccessMessage(null);
    clearCallbackState();

    if (!isConfigured) {
      setErrorMessage(
        'Authentication service is not configured yet. Set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY in your environment.'
      );
      return;
    }

    if (mode === 'signup') {
      if (fullName.trim().length < 2) {
        setErrorMessage('Please enter your full name (at least 2 characters).');
        return;
      }
      if (!validateEmail(email)) {
        setErrorMessage('Please enter a valid email address.');
        return;
      }
      if (password.length < 8) {
        setErrorMessage('Password must be at least 8 characters long.');
        return;
      }
      if (password !== confirmPassword) {
        setErrorMessage('Passwords do not match.');
        return;
      }

      setSubmitting(true);
      const result = await signUp({ fullName, email, password });
      setSubmitting(false);

      if (result.error) {
        setErrorMessage(result.error);
        return;
      }

      if (result.requiresEmailConfirmation) {
        setCanResendConfirmation(true);
        setSuccessMessage(
          `Confirmation email sent to ${email.trim()}. Click the link in your inbox to verify your account and open your dashboard.`
        );
        return;
      }

      onNavigate('dashboard');
      return;
    }

    if (mode === 'login') {
      if (!validateEmail(email)) {
        setErrorMessage('Please enter a valid email address.');
        return;
      }
      if (!password) {
        setErrorMessage('Please enter your password.');
        return;
      }

      setSubmitting(true);
      const result = await signIn({ email, password, rememberSession });
      setSubmitting(false);

      if (result.error) {
        setErrorMessage(result.error);
        setCanResendConfirmation(Boolean(result.emailNotConfirmed));
        return;
      }

      setCanResendConfirmation(false);
      onNavigate('dashboard');
      return;
    }

    if (mode === 'forgot-password') {
      if (!validateEmail(email)) {
        setErrorMessage('Please enter the email address associated with your account.');
        return;
      }

      setSubmitting(true);
      const result = await requestPasswordReset(email);
      setSubmitting(false);

      if (result.error) {
        setErrorMessage(result.error);
        return;
      }

      setSuccessMessage(
        'If an account exists for that email address, a password reset link has been sent. Check your inbox.'
      );
      return;
    }

    if (mode === 'reset-password') {
      if (password.length < 8) {
        setErrorMessage('New password must be at least 8 characters long.');
        return;
      }
      if (password !== confirmPassword) {
        setErrorMessage('Passwords do not match.');
        return;
      }

      setSubmitting(true);
      const result = await updatePassword(password);
      setSubmitting(false);

      if (result.error) {
        setErrorMessage(result.error);
        return;
      }

      setSuccessMessage('Your password has been updated. Redirecting to your dashboard...');
      setTimeout(() => onNavigate('dashboard'), 1200);
    }
  };

  const titleByMode: Record<AuthViewMode, string> = {
    login: 'Sign in to WHISPERX',
    signup: 'Create your account',
    'forgot-password': 'Reset your password',
    'reset-password': 'Set a new password',
  };

  const subtitleByMode: Record<AuthViewMode, string> = {
    login: 'Access your private lecture recordings, transcripts, and study notes.',
    signup: 'Start recording lectures and organising your study notes in minutes.',
    'forgot-password': 'Enter your account email and we will send you a password reset link.',
    'reset-password': 'Choose a strong new password for your WHISPERX account.',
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

        <div className="flex items-center gap-3">
          <ThemeToggle compact />
          <button
            type="button"
            onClick={() => onNavigate('landing')}
            className="inline-flex items-center gap-2 text-sm font-medium text-[#A1A1AA] hover:text-white transition-colors cursor-pointer"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>Back to Home</span>
          </button>
        </div>
      </div>

      <div className="mx-auto my-12 w-full max-w-[440px]">
        <div className="rounded-xl border border-white/10 bg-[#191923] p-8">
          <div className="border-b border-white/8 pb-6">
            <h1 className="font-display text-2xl font-bold tracking-tight text-white">
              {titleByMode[mode]}
            </h1>
            <p className="mt-1.5 text-xs leading-relaxed text-[#A1A1AA]">
              {subtitleByMode[mode]}
            </p>

            {(mode === 'login' || mode === 'signup') && (
              <div className="mt-5 grid grid-cols-2 gap-1 rounded-lg bg-[#14141D] p-1">
                <button
                  type="button"
                  onClick={() => switchMode('login')}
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
                  onClick={() => switchMode('signup')}
                  className={`rounded-md py-2 text-xs font-semibold transition-colors cursor-pointer ${
                    mode === 'signup'
                      ? 'bg-[#191923] text-white border border-white/10'
                      : 'text-[#A1A1AA] hover:text-white'
                  }`}
                >
                  Create Account
                </button>
              </div>
            )}
          </div>

          {redirectReason && !errorMessage && !successMessage && (
            <div
              role="status"
              className="mt-5 flex items-start gap-2.5 rounded-lg border border-white/10 bg-[#14141D] p-3 text-xs text-[#A1A1AA]"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#FF2D55]" aria-hidden="true" />
              <span>{redirectReason}</span>
            </div>
          )}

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
                    disabled={submitting}
                    className="w-full rounded-lg border border-white/10 bg-[#14141D] py-2.5 pl-10 pr-3 text-sm text-white placeholder-[#A1A1AA]/50 focus:border-[#FF2D55] focus:outline-none disabled:opacity-60"
                  />
                </div>
              </div>
            )}

            {(mode === 'login' || mode === 'signup' || mode === 'forgot-password') && (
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
                    disabled={submitting}
                    className="w-full rounded-lg border border-white/10 bg-[#14141D] py-2.5 pl-10 pr-3 text-sm text-white placeholder-[#A1A1AA]/50 focus:border-[#FF2D55] focus:outline-none disabled:opacity-60"
                  />
                </div>
              </div>
            )}

            {(mode === 'login' || mode === 'signup' || mode === 'reset-password') && (
              <div>
                <label htmlFor="auth-password" className="block text-xs font-medium text-white">
                  {mode === 'reset-password' ? 'New Password' : 'Password'}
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
                    placeholder={
                      mode === 'login' ? 'Enter your password' : 'Minimum 8 characters'
                    }
                    autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                    disabled={submitting}
                    className="w-full rounded-lg border border-white/10 bg-[#14141D] py-2.5 pl-10 pr-3 text-sm text-white placeholder-[#A1A1AA]/50 focus:border-[#FF2D55] focus:outline-none disabled:opacity-60"
                  />
                </div>
              </div>
            )}

            {(mode === 'signup' || mode === 'reset-password') && (
              <div>
                <label
                  htmlFor="auth-confirm-password"
                  className="block text-xs font-medium text-white"
                >
                  {mode === 'reset-password' ? 'Confirm New Password' : 'Confirm Password'}
                </label>
                <div className="relative mt-1.5">
                  <Lock
                    className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#A1A1AA]"
                    aria-hidden="true"
                  />
                  <input
                    id="auth-confirm-password"
                    type="password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Re-enter password"
                    autoComplete="new-password"
                    disabled={submitting}
                    className="w-full rounded-lg border border-white/10 bg-[#14141D] py-2.5 pl-10 pr-3 text-sm text-white placeholder-[#A1A1AA]/50 focus:border-[#FF2D55] focus:outline-none disabled:opacity-60"
                  />
                </div>
              </div>
            )}

            {mode === 'login' && (
              <div className="flex items-center justify-between gap-4 pt-1">
                <label className="inline-flex items-center gap-2 text-xs text-[#A1A1AA] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={rememberSession}
                    onChange={(e) => setRememberSession(e.target.checked)}
                    className="h-4 w-4 rounded accent-[#FF2D55]"
                  />
                  <span>Remember session</span>
                </label>

                <button
                  type="button"
                  onClick={() => switchMode('forgot-password')}
                  className="text-xs font-medium text-[#A1A1AA] hover:text-white transition-colors cursor-pointer"
                >
                  Forgot Password?
                </button>
              </div>
            )}

            {errorMessage && (
              <div
                role="alert"
                className="flex items-start gap-2.5 rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-xs leading-relaxed text-red-200"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" aria-hidden="true" />
                <span>{errorMessage}</span>
              </div>
            )}

            {successMessage && (
              <div
                role="status"
                className="flex items-start gap-2.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs leading-relaxed text-emerald-200"
              >
                <CheckCircle2
                  className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400"
                  aria-hidden="true"
                />
                <span>{successMessage}</span>
              </div>
            )}

            {canResendConfirmation && (mode === 'signup' || mode === 'login') && (
              <button
                type="button"
                disabled={resending}
                onClick={handleResendVerification}
                className="flex w-full items-center justify-center gap-2 rounded-lg border border-white/12 bg-[#14141D] px-4 py-2 text-xs font-medium text-white hover:border-white/25 transition-colors disabled:opacity-60 cursor-pointer"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${resending ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
                <span>{resending ? 'Resending Confirmation...' : 'Resend Confirmation Email'}</span>
              </button>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#FF2D55] px-4 py-2.5 text-sm font-semibold text-white transition-colors duration-150 hover:bg-[#E02448] disabled:opacity-60 cursor-pointer"
            >
              {submitting && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
              <span>
                {mode === 'login' && (submitting ? 'Signing In...' : 'Sign In')}
                {mode === 'signup' && (submitting ? 'Creating Account...' : 'Create Account')}
                {mode === 'forgot-password' &&
                  (submitting ? 'Sending Link...' : 'Send Reset Link')}
                {mode === 'reset-password' &&
                  (submitting ? 'Updating Password...' : 'Update Password')}
              </span>
            </button>
          </form>

          {(mode === 'forgot-password' || mode === 'reset-password') && (
            <div className="mt-6 border-t border-white/8 pt-4 text-center">
              <button
                type="button"
                onClick={() => switchMode('login')}
                className="text-xs font-medium text-[#A1A1AA] hover:text-white transition-colors cursor-pointer"
              >
                Return to Sign In
              </button>
            </div>
          )}
        </div>
      </div>

      <div className="mx-auto w-full max-w-[1200px] text-center text-xs text-[#A1A1AA]">
        WHISPERX · Every Word Matters.
      </div>
    </div>
  );
}
