import { createClient, type SupabaseClient, type User } from 'https://esm.sh/@supabase/supabase-js@2.49.1';

export interface AuthenticatedContext {
  user: User;
  supabase: SupabaseClient;
}

export async function requireAuthenticatedUser(
  req: Request
): Promise<AuthenticatedContext | { error: string; status: number }> {
  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const supabasePublicKey =
    Deno.env.get('SUPABASE_PUBLISHABLE_KEY') ?? Deno.env.get('SUPABASE_ANON_KEY');

  if (!supabaseUrl || !supabasePublicKey) {
    return {
      error: 'Supabase Edge Function runtime environment variables are not configured.',
      status: 500,
    };
  }

  const authHeader = req.headers.get('Authorization');
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return {
      error: 'Authentication required. Please sign in to continue.',
      status: 401,
    };
  }

  const supabase = createClient(supabaseUrl, supabasePublicKey, {
    global: {
      headers: {
        Authorization: authHeader,
      },
    },
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });

  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error || !user) {
    return {
      error: 'Your session has expired or is invalid. Please sign in again.',
      status: 401,
    };
  }

  return { user, supabase };
}
