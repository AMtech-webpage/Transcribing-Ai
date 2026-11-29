import {
  AlertCircle,
  ArrowRight,
  BookOpen,
  Clock,
  FileAudio,
  FileText,
  Loader2,
  Mic,
  RefreshCw,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { fetchUserWorkspaceData, type DashboardSnapshot } from '../services/whisperxApi';
import type { AppRoute } from '../types/whisperx';

interface DashboardPageProps {
  onNavigate: (route: AppRoute) => void;
  onOpenTranscript: (transcriptId: string, route?: AppRoute) => void;
}

function formatDuration(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  return [hrs, mins, secs].map((v) => String(v).padStart(2, '0')).join(':');
}

export function DashboardPage({ onNavigate, onOpenTranscript }: DashboardPageProps) {
  const { user } = useAuth();
  const fullName =
    (user?.user_metadata?.full_name as string | undefined)?.trim() ||
    user?.email?.split('@')[0] ||
    'there';

  const [snapshot, setSnapshot] = useState<DashboardSnapshot>({
    recordings: [],
    transcripts: [],
    summaries: [],
    studyNotes: [],
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchUserWorkspaceData();
      setSnapshot(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load workspace data.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const totalDurationSeconds = snapshot.recordings.reduce(
    (sum, rec) => sum + (rec.duration_seconds || 0),
    0
  );
  const activeJobsCount = snapshot.recordings.filter((r) => r.status === 'processing').length;
  const studyMaterialsCount = snapshot.summaries.length + snapshot.studyNotes.length;

  const metrics = [
    {
      label: 'Total Recording Duration',
      value: formatDuration(totalDurationSeconds),
      note: `${snapshot.recordings.length} saved recording${snapshot.recordings.length === 1 ? '' : 's'}`,
    },
    {
      label: 'Saved Transcripts',
      value: String(snapshot.transcripts.length),
      note: 'Available in your library',
    },
    {
      label: 'Processing Status',
      value: activeJobsCount > 0 ? `${activeJobsCount} Active` : 'Idle',
      note: activeJobsCount > 0 ? 'Deepgram transcription running' : 'No active jobs',
    },
    {
      label: 'Study Materials',
      value: String(studyMaterialsCount),
      note: 'Summaries & revision notes',
    },
  ];

  return (
    <div className="space-y-8">
      <section className="flex flex-col justify-between gap-6 border-b border-white/8 pb-8 sm:flex-row sm:items-end">
        <div>
          <p className="text-xs font-medium text-[#FF2D55]">Overview</p>
          <h1 className="mt-1.5 font-display text-2xl font-bold tracking-tight text-white sm:text-3xl">
            Welcome back, {fullName}
          </h1>
          <p className="mt-2 max-w-2xl text-sm text-[#A1A1AA]">
            Start a new lecture recording, upload an audio file, or review your saved transcripts
            and study notes.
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

      {error && (
        <div
          role="alert"
          className="flex items-center justify-between gap-4 rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-xs text-red-200"
        >
          <div className="flex items-center gap-2.5">
            <AlertCircle className="h-4 w-4 shrink-0 text-red-400" aria-hidden="true" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={() => void loadData()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-red-400/30 px-3 py-1.5 font-medium text-white hover:bg-red-500/20 cursor-pointer shrink-0"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Retry</span>
          </button>
        </div>
      )}

      <section aria-label="Workspace statistics" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {metrics.map((metric) => (
          <div key={metric.label} className="rounded-xl border border-white/8 bg-[#191923] p-5">
            <p className="text-xs font-medium text-[#A1A1AA]">{metric.label}</p>
            <p className="mt-3 font-mono text-2xl font-semibold tabular-nums text-white">
              {loading ? '...' : metric.value}
            </p>
            <p className="mt-2 text-xs text-[#A1A1AA]/80">{metric.note}</p>
          </div>
        ))}
      </section>

      <section className="grid gap-6 lg:grid-cols-12">
        <div className="rounded-xl border border-white/8 bg-[#191923] p-6 lg:col-span-7">
          <div className="flex items-center justify-between gap-4 border-b border-white/8 pb-4">
            <div>
              <h2 className="font-display text-base font-semibold text-white">Recent Recordings</h2>
              <p className="mt-0.5 text-xs text-[#A1A1AA]">
                Your latest recorded lectures and uploaded audio files
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('library')}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[#A1A1AA] hover:text-white transition-colors whitespace-nowrap cursor-pointer"
            >
              <span>View All</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>

          {loading ? (
            <div className="flex items-center justify-center py-12 text-xs text-[#A1A1AA]">
              <Loader2 className="mr-2 h-4 w-4 animate-spin text-[#FF2D55]" aria-hidden="true" />
              <span>Loading recordings...</span>
            </div>
          ) : snapshot.recordings.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-12 text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-white/10 bg-[#14141D]">
                <Clock className="h-5 w-5 text-[#A1A1AA]" aria-hidden="true" />
              </div>
              <h3 className="mt-4 font-display text-base font-semibold text-white">
                No recordings yet
              </h3>
              <p className="mt-1.5 max-w-sm text-xs leading-relaxed text-[#A1A1AA]">
                Record a live lecture or upload an audio file to begin building your transcript
                library.
              </p>
              <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={() => onNavigate('record')}
                  className="inline-flex items-center gap-2 rounded-lg bg-[#FF2D55] px-4 py-2 text-xs font-semibold text-white hover:bg-[#E02448] transition-colors cursor-pointer"
                >
                  <Mic className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Start Recording</span>
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('upload')}
                  className="inline-flex items-center gap-2 rounded-lg border border-white/10 bg-[#14141D] px-4 py-2 text-xs font-medium text-white hover:bg-[#09090F] transition-colors cursor-pointer"
                >
                  <span>Upload Audio</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="mt-4 divide-y divide-white/8">
              {snapshot.recordings.slice(0, 5).map((rec) => {
                const matchingTx = snapshot.transcripts.find((t) => t.recording_id === rec.id);
                return (
                  <div
                    key={rec.id}
                    className="flex items-center justify-between gap-4 py-3.5 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-medium text-white">{rec.title}</p>
                      <p className="mt-0.5 text-[#A1A1AA] tabular-nums">
                        {new Date(rec.created_at).toLocaleDateString()} ·{' '}
                        {formatDuration(rec.duration_seconds)} · {rec.status}
                      </p>
                    </div>
                    {matchingTx ? (
                      <button
                        type="button"
                        onClick={() => onOpenTranscript(matchingTx.id, 'editor')}
                        className="rounded-lg border border-white/10 bg-[#14141D] px-3 py-1.5 font-medium text-white hover:border-white/25 cursor-pointer shrink-0"
                      >
                        Open Transcript
                      </button>
                    ) : (
                      <span className="text-[#A1A1AA] shrink-0">{rec.status}</span>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="rounded-xl border border-white/8 bg-[#191923] p-6 lg:col-span-5">
          <div className="flex items-center justify-between gap-4 border-b border-white/8 pb-4">
            <div>
              <h2 className="font-display text-base font-semibold text-white">Recent Transcripts</h2>
              <p className="mt-0.5 text-xs text-[#A1A1AA]">
                Transcribed lectures and study materials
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

          {loading ? (
            <div className="flex items-center justify-center py-12 text-xs text-[#A1A1AA]">
              <Loader2 className="mr-2 h-4 w-4 animate-spin text-[#FF2D55]" aria-hidden="true" />
              <span>Loading transcripts...</span>
            </div>
          ) : snapshot.transcripts.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-12 text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-white/10 bg-[#14141D]">
                <BookOpen className="h-5 w-5 text-[#A1A1AA]" aria-hidden="true" />
              </div>
              <h3 className="mt-4 font-display text-base font-semibold text-white">
                No transcripts saved
              </h3>
              <p className="mt-1.5 max-w-xs text-xs leading-relaxed text-[#A1A1AA]">
                Completed transcriptions, AI summaries, and revision notes will appear here once you
                transcribe a lecture.
              </p>
              <button
                type="button"
                onClick={() => onNavigate('editor')}
                className="mt-6 inline-flex items-center gap-2 rounded-lg border border-white/10 bg-[#14141D] px-4 py-2 text-xs font-medium text-white hover:bg-[#09090F] transition-colors cursor-pointer"
              >
                <FileText className="h-3.5 w-3.5 text-[#A1A1AA]" aria-hidden="true" />
                <span>Open Transcript Editor</span>
              </button>
            </div>
          ) : (
            <div className="mt-4 divide-y divide-white/8">
              {snapshot.transcripts.slice(0, 5).map((tx) => (
                <div
                  key={tx.id}
                  className="flex items-center justify-between gap-3 py-3.5 text-xs"
                >
                  <div className="min-w-0">
                    <p className="truncate font-medium text-white">{tx.title}</p>
                    <p className="mt-0.5 text-[#A1A1AA] tabular-nums">
                      {tx.word_count} words · {tx.is_corrected ? 'Proofread' : 'Original'}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => onOpenTranscript(tx.id, 'editor')}
                      className="rounded-lg border border-white/10 bg-[#14141D] px-2.5 py-1.5 font-medium text-white hover:border-white/25 cursor-pointer"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenTranscript(tx.id, 'assistant')}
                      className="rounded-lg bg-[#FF2D55] px-2.5 py-1.5 font-semibold text-white hover:bg-[#E02448] cursor-pointer"
                    >
                      Study
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
