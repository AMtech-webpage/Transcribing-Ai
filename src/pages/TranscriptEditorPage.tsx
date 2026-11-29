import {
  AlertCircle,
  BookOpen,
  Check,
  CheckCircle2,
  Copy,
  Download,
  FileText,
  Loader2,
  Save,
  Search,
  Sparkles,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  exportTranscriptAsDocx,
  exportTranscriptAsPdf,
  exportTranscriptAsTxt,
} from '../lib/exporters';
import {
  correctTranscriptWithGemini,
  fetchUserWorkspaceData,
  updateTranscriptContent,
} from '../services/whisperxApi';
import type { AppRoute, Transcript, TranscriptViewMode } from '../types/whisperx';

interface TranscriptEditorPageProps {
  selectedTranscriptId: string | null;
  onSelectTranscript: (id: string) => void;
  onNavigate: (route: AppRoute) => void;
  onOpenStudyAssistant: (transcriptId: string) => void;
}

export function TranscriptEditorPage({
  selectedTranscriptId,
  onSelectTranscript,
  onNavigate,
  onOpenStudyAssistant,
}: TranscriptEditorPageProps) {
  const [transcripts, setTranscripts] = useState<Transcript[]>([]);
  const [loading, setLoading] = useState(true);

  const [titleDraft, setTitleDraft] = useState('');
  const [rawDraft, setRawDraft] = useState('');
  const [correctedDraft, setCorrectedDraft] = useState('');

  const [viewMode, setViewMode] = useState<TranscriptViewMode>('comparison');
  const [searchTerm, setSearchTerm] = useState('');

  const [saving, setSaving] = useState(false);
  const [correcting, setCorrecting] = useState(false);
  const correctingRef = useRef(false);
  const [copied, setCopied] = useState(false);
  const [uncertainSpans, setUncertainSpans] = useState<
    Array<{ original: string; suggested: string; reason: string }>
  >([]);

  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const loadTranscripts = useCallback(async () => {
    setLoading(true);
    setErrorMessage(null);
    try {
      const data = await fetchUserWorkspaceData();
      setTranscripts(data.transcripts);

      const target =
        data.transcripts.find((t) => t.id === selectedTranscriptId) ?? data.transcripts[0] ?? null;

      if (target) {
        if (target.id !== selectedTranscriptId) {
          onSelectTranscript(target.id);
        }
        setTitleDraft(target.title);
        setRawDraft(target.raw_text);
        setCorrectedDraft(target.corrected_text ?? '');
      }
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to load transcripts.');
    } finally {
      setLoading(false);
    }
  }, [selectedTranscriptId, onSelectTranscript]);

  useEffect(() => {
    void loadTranscripts();
  }, [loadTranscripts]);

  const activeTranscript =
    transcripts.find((t) => t.id === selectedTranscriptId) ?? transcripts[0] ?? null;

  const handleTranscriptSwitch = (id: string) => {
    onSelectTranscript(id);
    const chosen = transcripts.find((t) => t.id === id);
    if (chosen) {
      setTitleDraft(chosen.title);
      setRawDraft(chosen.raw_text);
      setCorrectedDraft(chosen.corrected_text ?? '');
      setUncertainSpans([]);
      setStatusMessage(null);
      setErrorMessage(null);
    }
  };

  const handleSaveChanges = async () => {
    if (!activeTranscript) return;
    setSaving(true);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const updated = await updateTranscriptContent({
        transcriptId: activeTranscript.id,
        title: titleDraft,
        rawText: rawDraft,
        correctedText: correctedDraft.trim() ? correctedDraft : null,
      });
      setTranscripts((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
      setStatusMessage('Transcript changes saved to your account.');
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to save transcript changes.');
    } finally {
      setSaving(false);
    }
  };

  const handleRunCorrection = async () => {
    if (!activeTranscript || !rawDraft.trim() || correctingRef.current) return;
    correctingRef.current = true;
    setCorrecting(true);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const result = await correctTranscriptWithGemini({
        transcriptId: activeTranscript.id,
        transcriptText: rawDraft,
      });
      setCorrectedDraft(result.correctedText);
      setUncertainSpans(result.uncertainSpans ?? []);
      setTranscripts((prev) =>
        prev.map((t) =>
          t.id === activeTranscript.id
            ? {
                ...t,
                corrected_text: result.correctedText,
                intelligence_model: result.modelUsed,
                is_corrected: true,
              }
            : t
        )
      );
      setStatusMessage(
        result.uncertainSpans?.length
          ? `AI proofreading complete. Review ${result.uncertainSpans.length} flagged edit(s) below.`
          : 'AI proofreading complete and saved.'
      );
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Gemini proofreading failed. Please try again.'
      );
    } finally {
      correctingRef.current = false;
      setCorrecting(false);
    }
  };

  const activeTextForExport =
    (viewMode === 'original' ? rawDraft : correctedDraft || rawDraft).trim();

  const activeWordCount = activeTextForExport ? activeTextForExport.split(/\s+/).length : 0;
  const estimatedReadMinutes = activeWordCount > 0 ? Math.max(1, Math.ceil(activeWordCount / 200)) : 0;

  const handleCopy = async () => {
    if (!activeTextForExport) return;
    try {
      await navigator.clipboard.writeText(activeTextForExport);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setErrorMessage('Clipboard access was denied by the browser.');
    }
  };

  const countMatches = (text: string) => {
    if (!searchTerm.trim()) return 0;
    const escaped = searchTerm.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const matches = text.match(new RegExp(escaped, 'gi'));
    return matches ? matches.length : 0;
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center rounded-xl border border-white/8 bg-[#191923] py-20 text-xs text-[#A1A1AA]">
        <Loader2 className="mr-2 h-4 w-4 animate-spin text-[#FF2D55]" aria-hidden="true" />
        <span>Loading transcript editor...</span>
      </div>
    );
  }

  if (!activeTranscript) {
    return (
      <div className="space-y-6">
        <div className="border-b border-white/8 pb-6">
          <p className="text-xs font-medium text-[#FF2D55]">Verification & Editing</p>
          <h1 className="mt-1.5 font-display text-2xl font-bold tracking-tight text-white">
            Transcript Editor
          </h1>
        </div>
        <div className="flex flex-col items-center justify-center rounded-xl border border-white/8 bg-[#191923] py-20 text-center px-6">
          <FileText className="h-7 w-7 text-[#A1A1AA]" aria-hidden="true" />
          <h2 className="mt-4 font-display text-base font-semibold text-white">
            No transcripts available yet
          </h2>
          <p className="mt-1.5 max-w-sm text-xs text-[#A1A1AA]">
            Record a lecture or upload an audio file to inspect, edit, and proofread your
            transcripts here.
          </p>
          <div className="mt-6 flex gap-3">
            <button
              type="button"
              onClick={() => onNavigate('record')}
              className="rounded-lg bg-[#FF2D55] px-4 py-2 text-xs font-semibold text-white hover:bg-[#E02448] cursor-pointer"
            >
              Record Lecture
            </button>
            <button
              type="button"
              onClick={() => onNavigate('upload')}
              className="rounded-lg border border-white/10 bg-[#14141D] px-4 py-2 text-xs font-medium text-white hover:border-white/25 cursor-pointer"
            >
              Upload Audio
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 border-b border-white/8 pb-6 lg:flex-row lg:items-end">
        <div className="min-w-0 flex-1">
          <p className="text-xs font-medium text-[#FF2D55]">Verification & Editing</p>
          <div className="mt-1.5 flex flex-wrap items-center gap-3">
            <input
              type="text"
              value={titleDraft}
              onChange={(e) => setTitleDraft(e.target.value)}
              aria-label="Transcript title"
              className="min-w-[240px] flex-1 rounded-lg border border-white/10 bg-[#14141D] px-3 py-1.5 font-display text-xl font-bold tracking-tight text-white focus:border-[#FF2D55] focus:outline-none"
            />
            {transcripts.length > 1 && (
              <select
                value={activeTranscript.id}
                onChange={(e) => handleTranscriptSwitch(e.target.value)}
                aria-label="Switch transcript"
                className="rounded-lg border border-white/10 bg-[#14141D] px-3 py-2 text-xs text-white focus:border-[#FF2D55] focus:outline-none"
              >
                {transcripts.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.title}
                  </option>
                ))}
              </select>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={correcting || !rawDraft.trim()}
            onClick={() => void handleRunCorrection()}
            className="inline-flex items-center gap-2 rounded-lg bg-[#FF2D55] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#E02448] transition-colors whitespace-nowrap cursor-pointer disabled:opacity-60"
          >
            {correcting ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>{correcting ? 'Proofreading...' : 'AI Correction'}</span>
          </button>

          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSaveChanges()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/12 bg-[#14141D] px-3 py-2 text-xs font-medium text-white hover:border-white/25 cursor-pointer disabled:opacity-60"
          >
            {saving ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Save className="h-3.5 w-3.5 text-[#A1A1AA]" aria-hidden="true" />
            )}
            <span>Save</span>
          </button>

          <button
            type="button"
            onClick={() => onOpenStudyAssistant(activeTranscript.id)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/12 bg-[#14141D] px-3 py-2 text-xs font-medium text-white hover:border-white/25 cursor-pointer"
          >
            <BookOpen className="h-3.5 w-3.5 text-[#FF2D55]" aria-hidden="true" />
            <span>Study</span>
          </button>

          <button
            type="button"
            onClick={() => void handleCopy()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-[#14141D] px-3 py-2 text-xs font-medium text-white hover:border-white/25 cursor-pointer"
          >
            {copied ? (
              <Check className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
            ) : (
              <Copy className="h-3.5 w-3.5 text-[#A1A1AA]" aria-hidden="true" />
            )}
            <span>{copied ? 'Copied' : 'Copy'}</span>
          </button>

          <button
            type="button"
            onClick={() => exportTranscriptAsTxt(titleDraft, activeTextForExport)}
            className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-[#14141D] px-2.5 py-2 text-xs text-[#A1A1AA] hover:text-white cursor-pointer"
          >
            <Download className="h-3 w-3" aria-hidden="true" />
            <span>TXT</span>
          </button>

          <button
            type="button"
            onClick={() => exportTranscriptAsPdf(titleDraft, activeTextForExport)}
            className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-[#14141D] px-2.5 py-2 text-xs text-[#A1A1AA] hover:text-white cursor-pointer"
          >
            <Download className="h-3 w-3" aria-hidden="true" />
            <span>PDF</span>
          </button>

          <button
            type="button"
            onClick={() => void exportTranscriptAsDocx(titleDraft, activeTextForExport)}
            className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-[#14141D] px-2.5 py-2 text-xs text-[#A1A1AA] hover:text-white cursor-pointer"
          >
            <Download className="h-3 w-3" aria-hidden="true" />
            <span>DOCX</span>
          </button>
        </div>
      </div>

      {/* Editor Toolbar */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div className="flex items-center gap-1 rounded-lg border border-white/8 bg-[#14141D] p-1">
          {(
            [
              { id: 'original', label: 'Original Transcript' },
              { id: 'corrected', label: 'AI-Corrected' },
              { id: 'comparison', label: 'Side-by-Side' },
            ] as const
          ).map((mode) => (
            <button
              key={mode.id}
              type="button"
              onClick={() => setViewMode(mode.id)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                viewMode === mode.id
                  ? 'bg-[#191923] text-white border border-white/10'
                  : 'text-[#A1A1AA] hover:text-white'
              }`}
            >
              {mode.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <span
            aria-live="polite"
            className="font-mono text-xs tabular-nums text-[#A1A1AA] whitespace-nowrap"
          >
            <strong className="font-semibold text-white">
              {activeWordCount.toLocaleString()}
            </strong>{' '}
            {activeWordCount === 1 ? 'word' : 'words'}
            {estimatedReadMinutes > 0 && ` · ~${estimatedReadMinutes} min read`}
          </span>
          {searchTerm.trim() && (
            <span className="font-mono text-xs tabular-nums text-[#FF2D55] whitespace-nowrap">
              {countMatches(activeTextForExport)} matches
            </span>
          )}
          <div className="relative w-full sm:w-64">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#A1A1AA]"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Find in transcript..."
              aria-label="Find in transcript"
              className="w-full rounded-lg border border-white/10 bg-[#14141D] py-2 pl-8 pr-3 text-xs text-white placeholder-[#A1A1AA]/50 focus:border-[#FF2D55] focus:outline-none"
            />
          </div>
        </div>
      </div>

      {errorMessage && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-lg border border-red-500/30 bg-red-500/10 p-3.5 text-xs text-red-200"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" aria-hidden="true" />
          <span>{errorMessage}</span>
        </div>
      )}

      {statusMessage && (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3.5 text-xs text-emerald-200"
        >
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" aria-hidden="true" />
          <span>{statusMessage}</span>
        </div>
      )}

      {/* Editor Panes */}
      <div
        className={`grid gap-6 ${viewMode === 'comparison' ? 'lg:grid-cols-2' : 'grid-cols-1'}`}
      >
        {(viewMode === 'original' || viewMode === 'comparison') && (
          <div className="rounded-xl border border-white/8 bg-[#191923] p-5">
            <div className="flex items-center justify-between border-b border-white/8 pb-3">
              <h2 className="font-display text-sm font-semibold text-white">Original Transcript</h2>
              <span className="font-mono text-xs tabular-nums text-[#A1A1AA]">
                {rawDraft.trim() ? rawDraft.trim().split(/\s+/).length : 0} words
              </span>
            </div>
            <textarea
              value={rawDraft}
              onChange={(e) => setRawDraft(e.target.value)}
              rows={18}
              aria-label="Original transcript text"
              className="mt-4 w-full resize-y rounded-lg border border-white/8 bg-[#14141D] p-4 text-sm leading-relaxed text-white focus:border-[#FF2D55] focus:outline-none"
            />
          </div>
        )}

        {(viewMode === 'corrected' || viewMode === 'comparison') && (
          <div className="rounded-xl border border-white/8 bg-[#191923] p-5">
            <div className="flex items-center justify-between border-b border-white/8 pb-3">
              <h2 className="font-display text-sm font-semibold text-white">
                AI-Corrected Transcript
              </h2>
              <span className="font-mono text-xs tabular-nums text-[#A1A1AA]">
                {correctedDraft.trim() ? correctedDraft.trim().split(/\s+/).length : 0} words
              </span>
            </div>
            <textarea
              value={correctedDraft}
              onChange={(e) => setCorrectedDraft(e.target.value)}
              rows={18}
              placeholder="Click AI Correction to proofread grammar, spelling, and punctuation while protecting technical terms..."
              aria-label="AI-corrected transcript text"
              className="mt-4 w-full resize-y rounded-lg border border-white/8 bg-[#14141D] p-4 text-sm leading-relaxed text-white placeholder-[#A1A1AA]/50 focus:border-[#FF2D55] focus:outline-none"
            />
          </div>
        )}
      </div>

      {/* Uncertain Corrections Review Panel */}
      {uncertainSpans.length > 0 && (
        <div className="rounded-xl border border-amber-500/30 bg-[#191923] p-5">
          <h3 className="font-display text-sm font-semibold text-white">
            Flagged Uncertain Corrections ({uncertainSpans.length})
          </h3>
          <p className="mt-1 text-xs text-[#A1A1AA]">
            Review terms where audio clarity was ambiguous so lecturer meaning is never altered.
          </p>
          <div className="mt-4 grid gap-3 md:grid-cols-2">
            {uncertainSpans.map((span, idx) => (
              <div
                key={idx}
                className="rounded-lg border border-white/8 bg-[#14141D] p-3.5 text-xs space-y-1.5"
              >
                <p className="text-[#A1A1AA]">
                  Original: <span className="text-white">{span.original}</span>
                </p>
                <p className="text-[#A1A1AA]">
                  Suggested: <span className="text-[#FF2D55] font-medium">{span.suggested}</span>
                </p>
                <p className="text-[#A1A1AA]/90">{span.reason}</p>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
