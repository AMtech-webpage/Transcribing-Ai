import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const REMEMBER_SESSION_KEY = 'whisperx_remember_session';

export function getRememberSessionPreference(): boolean {
  try {
    const stored = window.localStorage.getItem(REMEMBER_SESSION_KEY);
    return stored !== 'false';
  } catch {
    return true;
  }
}

export function setRememberSessionPreference(remember: boolean): void {
  try {
    window.localStorage.setItem(REMEMBER_SESSION_KEY, remember ? 'true' : 'false');
    if (!remember) {
      Object.keys(window.localStorage).forEach((key) => {
        if (key.startsWith('sb-') && key.endsWith('-auth-token')) {
          const val = window.localStorage.getItem(key);
          if (val) {
            window.sessionStorage.setItem(key, val);
          }
          window.localStorage.removeItem(key);
        }
      });
    }
  } catch {
    // Ignore storage errors in restricted contexts
  }
}

const adaptiveAuthStorage = {
  getItem(key: string): string | null {
    try {
      return window.localStorage.getItem(key) ?? window.sessionStorage.getItem(key);
    } catch {
      return null;
    }
  },
  setItem(key: string, value: string): void {
    try {
      if (getRememberSessionPreference()) {
        window.localStorage.setItem(key, value);
        window.sessionStorage.removeItem(key);
      } else {
        window.sessionStorage.setItem(key, value);
        window.localStorage.removeItem(key);
      }
    } catch {
      // Ignore storage quota errors
    }
  },
  removeItem(key: string): void {
    try {
      window.localStorage.removeItem(key);
      window.sessionStorage.removeItem(key);
    } catch {
      // Ignore storage errors
    }
  },
};

export function getAppBaseUrl(): string {
  const configuredOrigin = (import.meta.env.VITE_APP_URL as string | undefined)?.trim();
  if (configuredOrigin && /^https?:\/\//i.test(configuredOrigin)) {
    return configuredOrigin.replace(/\/+$/, '');
  }
  return window.location.origin.replace(/\/+$/, '');
}

export function getAuthCallbackUrl(mode?: 'signup' | 'reset-password'): string {
  const baseUrl = getAppBaseUrl();
  if (mode === 'reset-password') {
    return `${baseUrl}/auth/callback?mode=reset-password`;
  }
  return `${baseUrl}/auth/callback`;
}

const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim();
const supabasePublishableKey = (
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined
)?.trim();

export const isSupabaseConfigured = Boolean(
  supabaseUrl &&
    supabasePublishableKey &&
    supabaseUrl.startsWith('http') &&
    !supabaseUrl.includes('your-project-ref') &&
    !supabasePublishableKey.includes('your-supabase-publishable-key') &&
    !supabasePublishableKey.startsWith('sb_secret_')
);

let supabaseInstance: SupabaseClient | null = null;

if (isSupabaseConfigured && supabaseUrl && supabasePublishableKey) {
  supabaseInstance = createClient(supabaseUrl, supabasePublishableKey, {
    auth: {
      flowType: 'pkce',
      persistSession: true,
      autoRefreshToken: true,
      // We process PKCE code / token_hash / hash fragments explicitly in AuthContext
      // so we can capture verification errors and route verified users cleanly.
      detectSessionInUrl: false,
      storage: adaptiveAuthStorage,
    },
  });
}

export function getSupabaseClient(): SupabaseClient {
  if (!supabaseInstance) {
    throw new Error(
      'Supabase is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY in your environment.'
    );
  }
  return supabaseInstance;
}

export const supabase = supabaseInstance;
