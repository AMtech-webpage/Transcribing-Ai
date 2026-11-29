import type { Session, User } from '@supabase/supabase-js';
import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import {
  getSupabaseClient,
  isSupabaseConfigured,
  setRememberSessionPreference,
  supabase,
} from '../lib/supabase';

interface AuthActionResult {
  error: string | null;
  requiresEmailConfirmation?: boolean;
}

interface AuthContextValue {
  user: User | null;
  session: Session | null;
  loading: boolean;
  isRecoveryMode: boolean;
  isConfigured: boolean;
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
  requestPasswordReset: (email: string) => Promise<AuthActionResult>;
  updatePassword: (newPassword: string) => Promise<AuthActionResult>;
  signOut: () => Promise<AuthActionResult>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function formatAuthError(err: unknown): string {
  if (err instanceof Error) {
    const msg = err.message;
    if (msg.toLowerCase().includes('invalid login credentials')) {
      return 'Incorrect email or password. Please verify your credentials and try again.';
    }
    if (msg.toLowerCase().includes('email not confirmed')) {
      return 'Your email address has not been confirmed yet. Please check your inbox for the verification link.';
    }
    if (msg.toLowerCase().includes('user already registered')) {
      return 'An account with this email address already exists. Try signing in instead.';
    }
    return msg;
  }
  return 'An unexpected authentication error occurred. Please try again.';
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState<boolean>(isSupabaseConfigured);
  const [isRecoveryMode, setIsRecoveryMode] = useState<boolean>(() => {
    try {
      const hash = window.location.hash;
      const params = new URLSearchParams(window.location.search);
      return hash.includes('type=recovery') || params.get('mode') === 'reset-password';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    if (!supabase) {
      setLoading(false);
      return;
    }

    let mounted = true;

    supabase.auth
      .getSession()
      .then(({ data, error }) => {
        if (!mounted) return;
        if (!error) {
          setSession(data.session);
          setUser(data.session?.user ?? null);
        }
        setLoading(false);
      })
      .catch(() => {
        if (mounted) setLoading(false);
      });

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
              emailRedirectTo: window.location.origin,
            },
          });

          if (error) {
            return { error: formatAuthError(error) };
          }

          // Supabase returns user with identities = [] if email is already registered when email confirmation is enabled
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
          const redirectUrl = `${window.location.origin}/?mode=reset-password`;
          const { error } = await client.auth.resetPasswordForEmail(email.trim(), {
            redirectTo: redirectUrl,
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
          return { error: null };
        } catch (err) {
          return { error: formatAuthError(err) };
        }
      },
    }),
    [user, session, loading, isRecoveryMode]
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
