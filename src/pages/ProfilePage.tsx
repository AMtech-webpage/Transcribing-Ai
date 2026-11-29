import { ShieldCheck, User } from 'lucide-react';
import { getEnvironmentReadiness } from '../config/whisperx';
import type { AppRoute } from '../types/whisperx';

interface ProfilePageProps {
  onNavigate: (route: AppRoute) => void;
}

export function ProfilePage({ onNavigate }: ProfilePageProps) {
  const envStatus = getEnvironmentReadiness();

  return (
    <div className="space-y-8">
      <div className="flex flex-col justify-between gap-4 border-b border-white/8 pb-6 sm:flex-row sm:items-end">
        <div>
          <p className="text-xs font-medium text-[#FF2D55]">Account</p>
          <h1 className="mt-1.5 font-display text-2xl font-bold tracking-tight text-white">
            User Profile
          </h1>
          <p className="mt-1.5 text-sm text-[#A1A1AA]">
            Manage your academic identity, language preferences, and Supabase session details.
          </p>
        </div>

        <button
          type="button"
          onClick={() => onNavigate('auth')}
          className="rounded-lg bg-[#FF2D55] px-4 py-2 text-xs font-semibold text-white hover:bg-[#E02448] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          Sign In / Create Account
        </button>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        <div className="rounded-xl border border-white/8 bg-[#191923] p-6 lg:col-span-7">
          <div className="flex items-center gap-4 border-b border-white/8 pb-5">
            <div className="flex h-14 w-14 items-center justify-center rounded-xl border border-white/10 bg-[#14141D]">
              <User className="h-6 w-6 text-[#A1A1AA]" aria-hidden="true" />
            </div>
            <div>
              <h2 className="font-display text-base font-semibold text-white">
                Guest Workspace (Phase 1)
              </h2>
              <p className="mt-0.5 text-xs text-[#A1A1AA]">
                Supabase Auth session binds to `public.profiles` in Phase 4
              </p>
            </div>
          </div>

          <dl className="mt-5 grid gap-4 text-xs sm:grid-cols-2">
            <div className="border-b border-white/6 pb-3">
              <dt className="text-[#A1A1AA]">Authentication Provider</dt>
              <dd className="mt-1 font-medium text-white">Supabase Auth (Phase 4)</dd>
            </div>
            <div className="border-b border-white/6 pb-3">
              <dt className="text-[#A1A1AA]">Row Level Security</dt>
              <dd className="mt-1 font-medium text-white">Enabled across 6 tables</dd>
            </div>
            <div className="border-b border-white/6 pb-3">
              <dt className="text-[#A1A1AA]">Client Config Status</dt>
              <dd className="mt-1 font-medium text-white">
                {envStatus.supabaseConfigured ? 'Configured' : 'Awaiting .env.local keys'}
              </dd>
            </div>
            <div className="border-b border-white/6 pb-3">
              <dt className="text-[#A1A1AA]">Audio Storage Bucket</dt>
              <dd className="mt-1 font-medium text-white">Private `lecture-audio`</dd>
            </div>
          </dl>
        </div>

        <div className="rounded-xl border border-white/8 bg-[#14141D] p-6 lg:col-span-5">
          <div className="flex items-center gap-2 text-sm font-semibold text-white">
            <ShieldCheck className="h-4 w-4 text-[#FF2D55]" aria-hidden="true" />
            <span>Data Ownership & Privacy</span>
          </div>
          <p className="mt-3 text-xs leading-relaxed text-[#A1A1AA]">
            Every row in <span className="font-mono text-white">recordings</span>,{' '}
            <span className="font-mono text-white">transcripts</span>,{' '}
            <span className="font-mono text-white">transcript_segments</span>,{' '}
            <span className="font-mono text-white">ai_summaries</span>, and{' '}
            <span className="font-mono text-white">study_notes</span> enforces{' '}
            <span className="font-mono text-white">auth.uid() = user_id</span> in PostgreSQL.
          </p>
        </div>
      </div>
    </div>
  );
}
