import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Clock,
  FileAudio,
  FileText,
  Mic,
  ShieldAlert,
} from 'lucide-react';
import { getEnvironmentReadiness, PHASE_ROADMAP } from '../config/whisperx';
import type { AppRoute } from '../types/whisperx';

interface DashboardPageProps {
  onNavigate: (route: AppRoute) => void;
  userName?: string | null;
}

export function DashboardPage({ onNavigate, userName }: DashboardPageProps) {
  const envStatus = getEnvironmentReadiness();

  const metrics = [
    { label: 'Total Recorded Hours', value: '0.00 hrs', note: 'Tracked by recording timestamps' },
    { label: 'Total Transcripts', value: '0', note: 'Stored in Supabase PostgreSQL' },
    { label: 'Processing Queue', value: 'Idle', note: 'Groq segment worker status' },
    { label: 'AI Study Summaries', value: '0', note: 'Generated from verified text' },
  ];

  return (
    <div className="space-y-8">
      {/* Welcome Header & Primary Triggers */}
      <section className="flex flex-col justify-between gap-6 border-b border-white/8 pb-8 sm:flex-row sm:items-end">
        <div>
          <p className="text-xs font-medium text-[#FF2D55]">Workspace Overview</p>
          <h1 className="mt-1.5 font-display text-2xl font-bold tracking-tight text-white sm:text-3xl">
            {userName ? `Welcome back, ${userName}` : 'Welcome to WHISPERX'}
          </h1>
          <p className="mt-2 max-w-2xl text-sm text-[#A1A1AA]">
            Capture lectures in the background, monitor transcription segments, and organize
            transcript-grounded study materials from one place.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => onNavigate('upload')}
            className="inline-flex items-center gap-2 rounded-lg border border-white/12 bg-[#14141D] px-4 py-2.5 text-sm font-medium text-white transition-colors duration-150 hover:border-white/25 hover:bg-[#191923] whitespace-nowrap cursor-pointer"
          >
            <FileAudio className="h-4 w-4 text-[#A1A1AA]" aria-hidden="true" />
            <span>Upload Audio</span>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('record')}
            className="inline-flex items-center gap-2 rounded-lg bg-[#FF2D55] px-4 py-2.5 text-sm font-semibold text-white transition-colors duration-150 hover:bg-[#E02448] whitespace-nowrap cursor-pointer"
          >
            <Mic className="h-4 w-4" aria-hidden="true" />
            <span>Start Recording</span>
          </button>
        </div>
      </section>

      {/* 4-Column Tabular Metrics Strip */}
      <section aria-label="Workspace statistics" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {metrics.map((metric) => (
          <div
            key={metric.label}
            className="rounded-xl border border-white/8 bg-[#191923] p-5"
          >
            <p className="text-xs font-medium text-[#A1A1AA]">{metric.label}</p>
            <p className="mt-3 font-mono text-2xl font-semibold tabular-nums text-white">
              {metric.value}
            </p>
            <p className="mt-2 text-xs text-[#A1A1AA]/80">{metric.note}</p>
          </div>
        ))}
      </section>

      {/* Main Content Split: Recent Recordings & Recent AI Summaries */}
      <section className="grid gap-6 lg:grid-cols-12">
        {/* Recent Recordings (7 columns) */}
        <div className="rounded-xl border border-white/8 bg-[#191923] p-6 lg:col-span-7">
          <div className="flex items-center justify-between gap-4 border-b border-white/8 pb-4">
            <div>
              <h2 className="font-display text-base font-semibold text-white">Recent Recordings</h2>
              <p className="mt-0.5 text-xs text-[#A1A1AA]">
                Recorded lectures and uploaded audio files
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('library')}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[#A1A1AA] hover:text-white transition-colors whitespace-nowrap cursor-pointer"
            >
              <span>View Library</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>

          {/* Honest Empty State (Zero fabricated recordings) */}
          <div className="flex flex-col items-center justify-center py-12 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-white/10 bg-[#14141D]">
              <Clock className="h-5 w-5 text-[#A1A1AA]" aria-hidden="true" />
            </div>
            <h3 className="mt-4 font-display text-base font-semibold text-white">
              No recordings yet
            </h3>
            <p className="mt-1.5 max-w-sm text-xs leading-relaxed text-[#A1A1AA]">
              Once live microphone capture (Phase 2) and Supabase storage (Phase 4) are connected,
              your lectures, segment statuses, and durations will appear here.
            </p>
            <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => onNavigate('record')}
                className="inline-flex items-center gap-2 rounded-lg bg-[#FF2D55] px-4 py-2 text-xs font-semibold text-white hover:bg-[#E02448] transition-colors cursor-pointer"
              >
                <Mic className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Open Recording Workspace</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('upload')}
                className="inline-flex items-center gap-2 rounded-lg border border-white/10 bg-[#14141D] px-4 py-2 text-xs font-medium text-white hover:bg-[#09090F] transition-colors cursor-pointer"
              >
                <span>Inspect Audio Upload</span>
              </button>
            </div>
          </div>
        </div>

        {/* Recent AI Summaries (5 columns) */}
        <div className="rounded-xl border border-white/8 bg-[#191923] p-6 lg:col-span-5">
          <div className="flex items-center justify-between gap-4 border-b border-white/8 pb-4">
            <div>
              <h2 className="font-display text-base font-semibold text-white">
                Recent AI Summaries
              </h2>
              <p className="mt-0.5 text-xs text-[#A1A1AA]">
                Key concepts and revision guides generated by Gemini
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('assistant')}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[#A1A1AA] hover:text-white transition-colors whitespace-nowrap cursor-pointer"
            >
              <span>Study Assistant</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>

          <div className="flex flex-col items-center justify-center py-12 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-white/10 bg-[#14141D]">
              <BookOpen className="h-5 w-5 text-[#A1A1AA]" aria-hidden="true" />
            </div>
            <h3 className="mt-4 font-display text-base font-semibold text-white">
              No study summaries generated
            </h3>
            <p className="mt-1.5 max-w-xs text-xs leading-relaxed text-[#A1A1AA]">
              Summaries, key definitions, and flashcards are generated directly from verified
              lecture transcripts in Phase 7—never from fabricated placeholders.
            </p>
            <button
              type="button"
              onClick={() => onNavigate('editor')}
              className="mt-6 inline-flex items-center gap-2 rounded-lg border border-white/10 bg-[#14141D] px-4 py-2 text-xs font-medium text-white hover:bg-[#09090F] transition-colors cursor-pointer"
            >
              <FileText className="h-3.5 w-3.5 text-[#A1A1AA]" aria-hidden="true" />
              <span>Preview Transcript Editor</span>
            </button>
          </div>
        </div>
      </section>

      {/* Environment & Progressive Phase Status */}
      <section className="rounded-xl border border-white/8 bg-[#14141D] p-6">
        <div className="flex flex-col justify-between gap-4 border-b border-white/8 pb-5 sm:flex-row sm:items-center">
          <div>
            <h2 className="font-display text-base font-semibold text-white">
              Environment & Phase Readiness
            </h2>
            <p className="mt-1 text-xs text-[#A1A1AA]">
              Supabase public environment check and progressive build milestones
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('settings')}
            className="inline-flex items-center gap-2 rounded-lg border border-white/10 bg-[#191923] px-3.5 py-2 text-xs font-medium text-white hover:border-white/20 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span>Configure Preferences</span>
          </button>
        </div>

        <div className="mt-5 grid gap-6 lg:grid-cols-12">
          <div className="space-y-3 lg:col-span-4">
            <p className="text-xs font-medium text-[#A1A1AA]">Client Environment Checks</p>
            <div className="space-y-2.5 text-xs">
              <div className="flex items-center justify-between gap-2 border-b border-white/6 pb-2">
                <span className="text-white/90">VITE_SUPABASE_URL</span>
                {envStatus.supabaseUrlPresent ? (
                  <span className="inline-flex items-center gap-1.5 text-emerald-400">
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                    Configured
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 text-amber-400">
                    <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
                    Pending Phase 4
                  </span>
                )}
              </div>

              <div className="flex items-center justify-between gap-2 border-b border-white/6 pb-2">
                <span className="text-white/90">VITE_SUPABASE_ANON_KEY</span>
                {envStatus.supabaseAnonKeyPresent ? (
                  <span className="inline-flex items-center gap-1.5 text-emerald-400">
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                    Configured
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 text-amber-400">
                    <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
                    Pending Phase 4
                  </span>
                )}
              </div>

              <div className="flex items-center justify-between gap-2">
                <span className="text-white/90">AI Keys (Groq & Gemini)</span>
                <span className="text-[#A1A1AA]">Edge Function Only</span>
              </div>
            </div>
          </div>

          <div className="lg:col-span-8">
            <p className="text-xs font-medium text-[#A1A1AA]">Development Phases</p>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              {PHASE_ROADMAP.map((item) => (
                <div
                  key={item.phase}
                  className="flex items-start justify-between gap-3 rounded-lg border border-white/6 bg-[#191923] px-3.5 py-2.5"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-white truncate">
                      {item.phase}. {item.title}
                    </p>
                    <p className="mt-0.5 text-[11px] text-[#A1A1AA] line-clamp-1">
                      {item.summary}
                    </p>
                  </div>
                  <span
                    className={`shrink-0 text-[11px] font-medium ${
                      item.status === 'active' ? 'text-[#FF2D55]' : 'text-[#A1A1AA]'
                    }`}
                  >
                    {item.status === 'active' ? 'Active' : 'Next'}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
