import type { EmailOtpType, Session, User } from '@supabase/supabase-js';
import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import {
  getAuthCallbackUrl,
  getSupabaseClient,
  isSupabaseConfigured,
  setRememberSessionPreference,
  supabase,
} from '../lib/supabase';

export type AuthCallbackStatus = 'idle' | 'verifying' | 'verified' | 'error';

interface AuthActionResult {
  error: string | null;
  requiresEmailConfirmation?: boolean;
  emailNotConfirmed?: boolean;
}

interface AuthContextValue {
  user: User | null;
  session: Session | null;
  loading: boolean;
  isRecoveryMode: boolean;
  isConfigured: boolean;
  callbackStatus: AuthCallbackStatus;
  callbackError: string | null;
  clearCallbackState: () => void;
  clearRecoveryMode: () => void;
  signUp: (params: {
    fullName: string;
    email: string;
    password: string;
  }) => Promise<AuthActionResult>;
  signIn: (params: {
    email: string;
    password: string;
    rememberSession: boolean;
  }) => Promise<AuthActionResult>;
  resendVerificationEmail: (email: string) => Promise<AuthActionResult>;
  requestPasswordReset: (email: string) => Promise<AuthActionResult>;
  updatePassword: (newPassword: string) => Promise<AuthActionResult>;
  signOut: () => Promise<AuthActionResult>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function formatAuthError(err: unknown): string {
  if (err instanceof Error) {
    const msg = err.message;
    const lower = msg.toLowerCase();
    if (lower.includes('invalid login credentials')) {
      return 'Incorrect email or password. Please verify your credentials and try again.';
    }
    if (lower.includes('email not confirmed')) {
      return 'Your email address has not been confirmed yet. Check your inbox or request a new confirmation email below.';
    }
    if (lower.includes('user already registered')) {
      return 'An account with this email address already exists. Try signing in instead.';
    }
    if (lower.includes('token has expired') || lower.includes('otp_expired')) {
      return 'This verification link has expired or was already used. Please request a new link.';
    }
    if (lower.includes('rate limit')) {
      return 'Too many email requests. Please wait a moment before trying again.';
    }
    return msg;
  }
  return 'An unexpected authentication error occurred. Please try again.';
}

function cleanAuthUrlFromAddressBar(): void {
  try {
    if (window.location.pathname === '/auth/callback' || window.location.search || window.location.hash) {
      window.history.replaceState({}, document.title, '/');
    }
  } catch {
    // Ignore history API errors
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState<boolean>(isSupabaseConfigured);
  const [isRecoveryMode, setIsRecoveryMode] = useState<boolean>(false);
  const [callbackStatus, setCallbackStatus] = useState<AuthCallbackStatus>('idle');
  const [callbackError, setCallbackError] = useState<string | null>(null);

  useEffect(() => {
    if (!supabase) {
      setLoading(false);
      return;
    }

    const client = supabase;
    let mounted = true;

    const initializeAuth = async () => {
      const searchParams = new URLSearchParams(window.location.search);
      const hashString = window.location.hash.startsWith('#')
        ? window.location.hash.slice(1)
        : window.location.hash;
      const hashParams = new URLSearchParams(hashString);

      const urlError =
        searchParams.get('error_description') ||
        searchParams.get('error') ||
        hashParams.get('error_description') ||
        hashParams.get('error');

      const code = searchParams.get('code');
      const tokenHash = searchParams.get('token_hash');
      const otpType = (searchParams.get('type') || hashParams.get('type')) as EmailOtpType | null;
      const accessToken = hashParams.get('access_token');
      const refreshToken = hashParams.get('refresh_token');
      const modeParam = searchParams.get('mode');
      const isCallbackPath = window.location.pathname === '/auth/callback';

      const hasCallbackPayload = Boolean(
        urlError || code || (tokenHash && otpType) || (accessToken && refreshToken) || isCallbackPath
      );

      if (hasCallbackPayload) {
        if (mounted) {
          setCallbackStatus('verifying');
          setCallbackError(null);
        }

        if (urlError) {
          if (mounted) {
            setCallbackStatus('error');
            setCallbackError(decodeURIComponent(urlError.replace(/\+/g, ' ')));
            setLoading(false);
          }
          cleanAuthUrlFromAddressBar();
          return;
        }

        try {
          if (code) {
            const { data, error } = await client.auth.exchangeCodeForSession(code);
            if (error) {
              throw error;
            }
            if (mounted) {
              setSession(data.session);
              setUser(data.session?.user ?? null);
              if (modeParam === 'reset-password' || otpType === 'recovery') {
                setIsRecoveryMode(true);
              }
              setCallbackStatus('verified');
            }
            cleanAuthUrlFromAddressBar();
          } else if (tokenHash && otpType) {
            const { data, error } = await client.auth.verifyOtp({
              token_hash: tokenHash,
              type: otpType,
            });
            if (error) {
              throw error;
            }
            if (mounted) {
              setSession(data.session);
              setUser(data.session?.user ?? data.user ?? null);
              if (otpType === 'recovery' || modeParam === 'reset-password') {
                setIsRecoveryMode(true);
              }
              setCallbackStatus('verified');
            }
            cleanAuthUrlFromAddressBar();
          } else if (accessToken && refreshToken) {
            const { data, error } = await client.auth.setSession({
              access_token: accessToken,
              refresh_token: refreshToken,
            });
            if (error) {
              throw error;
            }
            if (mounted) {
              setSession(data.session);
              setUser(data.session?.user ?? null);
              if (otpType === 'recovery' || modeParam === 'reset-password') {
                setIsRecoveryMode(true);
              }
              setCallbackStatus('verified');
            }
            cleanAuthUrlFromAddressBar();
          } else {
            // /auth/callback hit without tokens: check if a session already exists
            const { data, error } = await client.auth.getSession();
            if (error) throw error;
            if (mounted) {
              setSession(data.session);
              setUser(data.session?.user ?? null);
              if (data.session) {
                if (modeParam === 'reset-password') {
                  setIsRecoveryMode(true);
                }
                setCallbackStatus('verified');
              } else {
                setCallbackStatus('error');
                setCallbackError(
                  'Email verification link is incomplete or has expired. Please sign in or request a new link.'
                );
              }
            }
            cleanAuthUrlFromAddressBar();
          }
        } catch (err) {
          if (mounted) {
            setCallbackStatus('error');
            setCallbackError(formatAuthError(err));
          }
          cleanAuthUrlFromAddressBar();
        } finally {
          if (mounted) {
            setLoading(false);
          }
        }
        return;
      }

      // Standard boot: restore existing session
      try {
        const { data, error } = await client.auth.getSession();
        if (!mounted) return;
        if (!error) {
          setSession(data.session);
          setUser(data.session?.user ?? null);
        }
      } finally {
        if (mounted) {
          setLoading(false);
        }
      }
    };

    void initializeAuth();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, nextSession) => {
      if (!mounted) return;
      setSession(nextSession);
      setUser(nextSession?.user ?? null);

      if (event === 'PASSWORD_RECOVERY') {
        setIsRecoveryMode(true);
      } else if (event === 'SIGNED_OUT') {
        setIsRecoveryMode(false);
        setCallbackStatus('idle');
      }
      setLoading(false);
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      session,
      loading,
      isRecoveryMode,
      isConfigured: isSupabaseConfigured,
      callbackStatus,
      callbackError,
      clearCallbackState: () => {
        setCallbackStatus('idle');
        setCallbackError(null);
      },
      clearRecoveryMode: () => setIsRecoveryMode(false),
      async signUp({ fullName, email, password }) {
        try {
          const client = getSupabaseClient();
          const { data, error } = await client.auth.signUp({
            email: email.trim(),
            password,
            options: {
              data: {
                full_name: fullName.trim(),
              },
              emailRedirectTo: getAuthCallbackUrl('signup'),
            },
          });

          if (error) {
            return { error: formatAuthError(error) };
          }

          if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
            return {
              error: 'An account with this email address already exists. Please sign in instead.',
            };
          }

          return {
            error: null,
            requiresEmailConfirmation: !data.session,
          };
        } catch (err) {
          return { error: formatAuthError(err) };
        }
      },
      async signIn({ email, password, rememberSession }) {
        try {
          setRememberSessionPreference(rememberSession);
          const client = getSupabaseClient();
          const { error } = await client.auth.signInWithPassword({
            email: email.trim(),
            password,
          });

          if (error) {
            const lower = error.message.toLowerCase();
            return {
              error: formatAuthError(error),
              emailNotConfirmed: lower.includes('email not confirmed'),
            };
          }

          return { error: null };
        } catch (err) {
          return { error: formatAuthError(err) };
        }
      },
      async resendVerificationEmail(email) {
        try {
          const client = getSupabaseClient();
          const { error } = await client.auth.resend({
            type: 'signup',
            email: email.trim(),
            options: {
              emailRedirectTo: getAuthCallbackUrl('signup'),
            },
          });

          if (error) {
            return { error: formatAuthError(error) };
          }

          return { error: null };
        } catch (err) {
          return { error: formatAuthError(err) };
        }
      },
      async requestPasswordReset(email) {
        try {
          const client = getSupabaseClient();
          const { error } = await client.auth.resetPasswordForEmail(email.trim(), {
            redirectTo: getAuthCallbackUrl('reset-password'),
          });

          if (error) {
            return { error: formatAuthError(error) };
          }

          return { error: null };
        } catch (err) {
          return { error: formatAuthError(err) };
        }
      },
      async updatePassword(newPassword) {
        try {
          const client = getSupabaseClient();
          const { error } = await client.auth.updateUser({
            password: newPassword,
          });

          if (error) {
            return { error: formatAuthError(error) };
          }

          setIsRecoveryMode(false);
          return { error: null };
        } catch (err) {
          return { error: formatAuthError(err) };
        }
      },
      async signOut() {
        try {
          const client = getSupabaseClient();
          const { error } = await client.auth.signOut();
          if (error) {
            return { error: formatAuthError(error) };
          }
          setSession(null);
          setUser(null);
          setIsRecoveryMode(false);
          setCallbackStatus('idle');
          setCallbackError(null);
          return { error: null };
        } catch (err) {
          return { error: formatAuthError(err) };
        }
      },
    }),
    [user, session, loading, isRecoveryMode, callbackStatus, callbackError]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider.');
  }
  return ctx;
}
