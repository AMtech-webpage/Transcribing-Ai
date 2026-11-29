import { LogOut, ShieldCheck, User } from 'lucide-react';
import { useState } from 'react';
import { useAuth } from '../context/AuthContext';
import type { AppRoute } from '../types/whisperx';

interface ProfilePageProps {
  onNavigate: (route: AppRoute) => void;
}

export function ProfilePage({ onNavigate }: ProfilePageProps) {
  const { user, signOut } = useAuth();
  const [signingOut, setSigningOut] = useState(false);

  const fullName =
    (user?.user_metadata?.full_name as string | undefined)?.trim() || 'WHISPERX Member';
  const email = user?.email ?? 'Not available';
  const createdDate = user?.created_at
    ? new Date(user.created_at).toLocaleDateString(undefined, {
        year: 'numeric',
        month: 'long',
        day: 'numeric',
      })
    : 'Recently';

  const handleLogout = async () => {
    setSigningOut(true);
    await signOut();
    setSigningOut(false);
    onNavigate('landing');
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col justify-between gap-4 border-b border-white/8 pb-6 sm:flex-row sm:items-end">
        <div>
          <p className="text-xs font-medium text-[#FF2D55]">Account</p>
          <h1 className="mt-1.5 font-display text-2xl font-bold tracking-tight text-white">
            User Profile
          </h1>
          <p className="mt-1.5 text-sm text-[#A1A1AA]">
            Review your authenticated account details and session security.
          </p>
        </div>

        <button
          type="button"
          disabled={signingOut}
          onClick={handleLogout}
          className="inline-flex items-center gap-2 rounded-lg border border-white/12 bg-[#14141D] px-4 py-2 text-xs font-medium text-white hover:border-white/25 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
        >
          <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{signingOut ? 'Signing Out...' : 'Sign Out'}</span>
        </button>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        <div className="rounded-xl border border-white/8 bg-[#191923] p-6 lg:col-span-7">
          <div className="flex items-center gap-4 border-b border-white/8 pb-5">
            <div className="flex h-14 w-14 items-center justify-center rounded-xl border border-white/10 bg-[#14141D]">
              <User className="h-6 w-6 text-[#FF2D55]" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2 className="truncate font-display text-base font-semibold text-white">
                {fullName}
              </h2>
              <p className="mt-0.5 truncate text-xs text-[#A1A1AA]">{email}</p>
            </div>
          </div>

          <dl className="mt-5 grid gap-4 text-xs sm:grid-cols-2">
            <div className="border-b border-white/6 pb-3">
              <dt className="text-[#A1A1AA]">Account Status</dt>
              <dd className="mt-1 font-medium text-white">Authenticated</dd>
            </div>
            <div className="border-b border-white/6 pb-3">
              <dt className="text-[#A1A1AA]">Member Since</dt>
              <dd className="mt-1 font-medium text-white">{createdDate}</dd>
            </div>
            <div className="border-b border-white/6 pb-3">
              <dt className="text-[#A1A1AA]">Email Address</dt>
              <dd className="mt-1 font-medium text-white truncate">{email}</dd>
            </div>
            <div className="border-b border-white/6 pb-3">
              <dt className="text-[#A1A1AA]">Password Management</dt>
              <dd className="mt-1">
                <button
                  type="button"
                  onClick={() => onNavigate('reset-password')}
                  className="font-medium text-[#FF2D55] hover:underline cursor-pointer"
                >
                  Change password
                </button>
              </dd>
            </div>
          </dl>
        </div>

        <div className="rounded-xl border border-white/8 bg-[#14141D] p-6 lg:col-span-5">
          <div className="flex items-center gap-2 text-sm font-semibold text-white">
            <ShieldCheck className="h-4 w-4 text-[#FF2D55]" aria-hidden="true" />
            <span>Private Account Isolation</span>
          </div>
          <p className="mt-3 text-xs leading-relaxed text-[#A1A1AA]">
            All recordings, transcripts, summaries, and revision notes in your workspace are strictly
            scoped to your authenticated account and protected by database row-level security.
          </p>
        </div>
      </div>
    </div>
  );
}
