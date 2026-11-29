import {
  AlertCircle,
  BookOpen,
  Check,
  Download,
  Edit3,
  FileText,
  Library,
  Loader2,
  Mic,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import {
  exportTranscriptAsDocx,
  exportTranscriptAsPdf,
  exportTranscriptAsTxt,
} from '../lib/exporters';
import {
  deleteRecordingCascade,
  fetchUserWorkspaceData,
  renameRecordingAndTranscript,
} from '../services/whisperxApi';
import type { AppRoute, Recording, Transcript } from '../types/whisperx';

interface TranscriptLibraryPageProps {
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

export function TranscriptLibraryPage({
  onNavigate,
  onOpenTranscript,
}: TranscriptLibraryPageProps) {
  const [recordings, setRecordings] = useState<Recording[]>([]);
  const [transcripts, setTranscripts] = useState<Transcript[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [filter, setFilter] = useState<'all' | 'corrected' | 'raw'>('all');

  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadLibrary = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchUserWorkspaceData();
      setRecordings(data.recordings);
      setTranscripts(data.transcripts);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load transcript library.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadLibrary();
  }, [loadLibrary]);

  const combinedItems = recordings.map((rec) => ({
    recording: rec,
    transcript: transcripts.find((t) => t.recording_id === rec.id) ?? null,
  }));

  const filteredItems = combinedItems.filter(({ recording, transcript }) => {
    const query = searchQuery.trim().toLowerCase();
    const matchesSearch =
      !query ||
      recording.title.toLowerCase().includes(query) ||
      (recording.course_name ?? '').toLowerCase().includes(query) ||
      (transcript?.raw_text ?? '').toLowerCase().includes(query);

    if (!matchesSearch) return false;
    if (filter === 'corrected') return Boolean(transcript?.is_corrected);
    if (filter === 'raw') return Boolean(transcript && !transcript.is_corrected);
    return true;
  });

  const handleRenameSubmit = async (recordingId: string, transcriptId?: string) => {
    if (!renameDraft.trim()) return;
    setBusyId(recordingId);
    try {
      await renameRecordingAndTranscript({
        recordingId,
        transcriptId,
        newTitle: renameDraft,
      });
      setRenamingId(null);
      await loadLibrary();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to rename recording.');
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (recording: Recording) => {
    setBusyId(recording.id);
    setError(null);
    try {
      await deleteRecordingCascade({
        recordingId: recording.id,
        storagePath: recording.storage_path,
      });
      await loadLibrary();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete recording.');
    } finally {
      setBusyId(null);
    }
  };

  const handleDownload = async (
    tx: Transcript,
    format: 'txt' | 'pdf' | 'docx'
  ) => {
    const content = tx.corrected_text || tx.raw_text || '';
    if (!content.trim()) return;

    if (format === 'txt') {
      exportTranscriptAsTxt(tx.title, content);
    } else if (format === 'pdf') {
      exportTranscriptAsPdf(tx.title, content);
    } else {
      await exportTranscriptAsDocx(tx.title, content);
    }
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col justify-between gap-4 border-b border-white/8 pb-6 sm:flex-row sm:items-end">
        <div>
          <p className="text-xs font-medium text-[#FF2D55]">Archive</p>
          <h1 className="mt-1.5 font-display text-2xl font-bold tracking-tight text-white">
            Transcript Library
          </h1>
          <p className="mt-1.5 text-sm text-[#A1A1AA]">
            Browse, search, edit, rename, and export your saved lecture transcripts.
          </p>
        </div>

        <button
          type="button"
          onClick={() => onNavigate('record')}
          className="inline-flex items-center gap-2 rounded-lg bg-[#FF2D55] px-4 py-2 text-xs font-semibold text-white hover:bg-[#E02448] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Mic className="h-3.5 w-3.5" aria-hidden="true" />
          <span>New Recording</span>
        </button>
      </div>

      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div className="relative flex-1 max-w-md">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#A1A1AA]"
            aria-hidden="true"
          />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search transcripts by title, course, or text..."
            aria-label="Search transcripts"
            className="w-full rounded-lg border border-white/10 bg-[#14141D] py-2 pl-9 pr-3 text-sm text-white placeholder-[#A1A1AA]/50 focus:border-[#FF2D55] focus:outline-none"
          />
        </div>

        <div className="flex items-center gap-1 rounded-lg bg-[#14141D] p-1 border border-white/8">
          {(
            [
              { id: 'all', label: 'All' },
              { id: 'corrected', label: 'AI-Corrected' },
              { id: 'raw', label: 'Original Only' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                filter === tab.id
                  ? 'bg-[#191923] text-white border border-white/10'
                  : 'text-[#A1A1AA] hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="flex items-center gap-2.5 rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-xs text-red-200"
        >
          <AlertCircle className="h-4 w-4 shrink-0 text-red-400" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {loading ? (
        <div className="flex items-center justify-center rounded-xl border border-white/8 bg-[#191923] py-16 text-xs text-[#A1A1AA]">
          <Loader2 className="mr-2 h-4 w-4 animate-spin text-[#FF2D55]" aria-hidden="true" />
          <span>Loading your recordings and transcripts...</span>
        </div>
      ) : filteredItems.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-xl border border-white/8 bg-[#191923] px-6 py-16 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-white/10 bg-[#14141D]">
            <Library className="h-5 w-5 text-[#A1A1AA]" aria-hidden="true" />
          </div>
          <h2 className="mt-4 font-display text-base font-semibold text-white">
            {searchQuery ? 'No matching transcripts found' : 'Your transcript library is empty'}
          </h2>
          <p className="mt-1.5 max-w-md text-xs leading-relaxed text-[#A1A1AA]">
            {searchQuery
              ? `No saved transcripts match "${searchQuery}". `
              : 'Recorded and uploaded lectures will appear here with recording dates, durations, and TXT, PDF, or DOCX export options.'}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredItems.map(({ recording, transcript }) => {
            const isRenaming = renamingId === recording.id;
            const isBusy = busyId === recording.id;

            return (
              <div
                key={recording.id}
                className="flex flex-col justify-between gap-4 rounded-xl border border-white/8 bg-[#191923] p-5 lg:flex-row lg:items-center"
              >
                <div className="min-w-0 flex-1">
                  {isRenaming ? (
                    <div className="flex items-center gap-2 max-w-md">
                      <input
                        type="text"
                        value={renameDraft}
                        onChange={(e) => setRenameDraft(e.target.value)}
                        aria-label="New recording title"
                        className="flex-1 rounded-lg border border-white/15 bg-[#14141D] px-3 py-1.5 text-sm text-white focus:border-[#FF2D55] focus:outline-none"
                      />
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleRenameSubmit(recording.id, transcript?.id)}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-[#FF2D55] text-white hover:bg-[#E02448] cursor-pointer"
                        aria-label="Confirm rename"
                      >
                        <Check className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setRenamingId(null)}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 text-[#A1A1AA] hover:text-white cursor-pointer"
                        aria-label="Cancel rename"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>
                  ) : (
                    <h2 className="truncate font-display text-base font-semibold text-white">
                      {recording.title}
                    </h2>
                  )}

                  <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#A1A1AA] tabular-nums">
                    {recording.course_name && <span>{recording.course_name}</span>}
                    {recording.course_name && <span aria-hidden="true">·</span>}
                    <span>{new Date(recording.created_at).toLocaleDateString()}</span>
                    <span aria-hidden="true">·</span>
                    <span>{formatDuration(recording.duration_seconds)}</span>
                    {transcript && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>{transcript.word_count} words</span>
                        <span aria-hidden="true">·</span>
                        <span>{transcript.is_corrected ? 'Proofread' : 'Original'}</span>
                      </>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {transcript && (
                    <>
                      <button
                        type="button"
                        onClick={() => onOpenTranscript(transcript.id, 'editor')}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-[#14141D] px-3 py-1.5 text-xs font-medium text-white hover:border-white/25 cursor-pointer"
                      >
                        <FileText className="h-3.5 w-3.5 text-[#A1A1AA]" aria-hidden="true" />
                        <span>Open</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => onOpenTranscript(transcript.id, 'assistant')}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-[#14141D] px-3 py-1.5 text-xs font-medium text-white hover:border-white/25 cursor-pointer"
                      >
                        <BookOpen className="h-3.5 w-3.5 text-[#FF2D55]" aria-hidden="true" />
                        <span>Study</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => void handleDownload(transcript, 'txt')}
                        className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-[#14141D] px-2.5 py-1.5 text-xs text-[#A1A1AA] hover:text-white cursor-pointer"
                        title="Download TXT"
                      >
                        <Download className="h-3 w-3" aria-hidden="true" />
                        <span>TXT</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => void handleDownload(transcript, 'pdf')}
                        className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-[#14141D] px-2.5 py-1.5 text-xs text-[#A1A1AA] hover:text-white cursor-pointer"
                        title="Download PDF"
                      >
                        <Download className="h-3 w-3" aria-hidden="true" />
                        <span>PDF</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => void handleDownload(transcript, 'docx')}
                        className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-[#14141D] px-2.5 py-1.5 text-xs text-[#A1A1AA] hover:text-white cursor-pointer"
                        title="Download DOCX"
                      >
                        <Download className="h-3 w-3" aria-hidden="true" />
                        <span>DOCX</span>
                      </button>
                    </>
                  )}

                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => {
                      setRenamingId(recording.id);
                      setRenameDraft(recording.title);
                    }}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 bg-[#14141D] text-[#A1A1AA] hover:text-white cursor-pointer"
                    aria-label={`Rename ${recording.title}`}
                  >
                    <Edit3 className="h-3.5 w-3.5" />
                  </button>

                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => void handleDelete(recording)}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 bg-[#14141D] text-[#A1A1AA] hover:text-red-400 cursor-pointer disabled:opacity-50"
                    aria-label={`Delete ${recording.title}`}
                  >
                    {isBusy ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Trash2 className="h-3.5 w-3.5" />
                    )}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
