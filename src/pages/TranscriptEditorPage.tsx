import { Copy, Download, FileText, Search, Sparkles } from 'lucide-react';
import { useState } from 'react';
import type { AppRoute, TranscriptViewMode } from '../types/whisperx';

interface TranscriptEditorPageProps {
  onNavigate: (route: AppRoute) => void;
}

export function TranscriptEditorPage({ onNavigate }: TranscriptEditorPageProps) {
  const [viewMode, setViewMode] = useState<TranscriptViewMode>('comparison');
  const [searchTerm, setSearchTerm] = useState('');
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 border-b border-white/8 pb-6 lg:flex-row lg:items-end">
        <div>
          <p className="text-xs font-medium text-[#FF2D55]">Verification & Editing</p>
          <h1 className="mt-1.5 font-display text-2xl font-bold tracking-tight text-white">
            Transcript Editor
          </h1>
          <p className="mt-1.5 text-sm text-[#A1A1AA]">
            Compare Original and AI-Corrected text side-by-side, accept or reject edits, and jump
            by timestamp.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() =>
              setStatusMessage('AI correction triggers Gemini via Supabase Edge Functions in Phase 6.')
            }
            className="inline-flex items-center gap-2 rounded-lg bg-[#FF2D55] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#E02448] transition-colors whitespace-nowrap cursor-pointer"
          >
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Run AI Correction</span>
          </button>

          <button
            type="button"
            onClick={() => setStatusMessage('Load or transcribe a lecture first to copy text.')}
            className="inline-flex items-center gap-2 rounded-lg border border-white/10 bg-[#14141D] px-3 py-2 text-xs font-medium text-white hover:border-white/25 transition-colors whitespace-nowrap cursor-pointer"
          >
            <Copy className="h-3.5 w-3.5 text-[#A1A1AA]" aria-hidden="true" />
            <span>Copy</span>
          </button>

          <button
            type="button"
            onClick={() =>
              setStatusMessage('Transcript exports (Markdown, TXT, SRT, JSON) complete in Phase 8.')
            }
            className="inline-flex items-center gap-2 rounded-lg border border-white/10 bg-[#14141D] px-3 py-2 text-xs font-medium text-white hover:border-white/25 transition-colors whitespace-nowrap cursor-pointer"
          >
            <Download className="h-3.5 w-3.5 text-[#A1A1AA]" aria-hidden="true" />
            <span>Export</span>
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

      {statusMessage && (
        <div
          role="status"
          className="rounded-lg border border-white/10 bg-[#14141D] px-4 py-3 text-xs text-[#A1A1AA]"
        >
          {statusMessage}
        </div>
      )}

      {/* Editor Workspace Panes */}
      <div
        className={`grid gap-6 ${
          viewMode === 'comparison' ? 'lg:grid-cols-2' : 'grid-cols-1'
        }`}
      >
        {(viewMode === 'original' || viewMode === 'comparison') && (
          <div className="rounded-xl border border-white/8 bg-[#191923] p-6">
            <div className="flex items-center justify-between border-b border-white/8 pb-3">
              <h2 className="font-display text-sm font-semibold text-white">
                Original Whisper Transcript
              </h2>
              <span className="font-mono text-xs text-[#A1A1AA]">Verbatim segments</span>
            </div>
            <div className="flex flex-col items-center justify-center py-16 text-center">
              <FileText className="h-6 w-6 text-[#A1A1AA]" aria-hidden="true" />
              <p className="mt-3 text-xs font-medium text-white">No transcript loaded</p>
              <p className="mt-1 max-w-xs text-xs text-[#A1A1AA]">
                Record or upload a lecture once Phases 2–5 are active to inspect timestamped Groq
                Whisper segments here.
              </p>
            </div>
          </div>
        )}

        {(viewMode === 'corrected' || viewMode === 'comparison') && (
          <div className="rounded-xl border border-white/8 bg-[#191923] p-6">
            <div className="flex items-center justify-between border-b border-white/8 pb-3">
              <h2 className="font-display text-sm font-semibold text-white">
                AI-Corrected Transcript
              </h2>
              <span className="font-mono text-xs text-[#A1A1AA]">Meaning preserved</span>
            </div>
            <div className="flex flex-col items-center justify-center py-16 text-center">
              <Sparkles className="h-6 w-6 text-[#A1A1AA]" aria-hidden="true" />
              <p className="mt-3 text-xs font-medium text-white">
                Gemini contextual correction awaiting transcript
              </p>
              <p className="mt-1 max-w-xs text-xs text-[#A1A1AA]">
                Uncertain corrections are flagged for manual review so scientific terminology and
                lecturer intent are never altered silently.
              </p>
              <button
                type="button"
                onClick={() => onNavigate('library')}
                className="mt-5 rounded-lg border border-white/10 bg-[#14141D] px-3.5 py-2 text-xs font-medium text-white hover:border-white/25 transition-colors cursor-pointer"
              >
                Open Transcript Library
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
