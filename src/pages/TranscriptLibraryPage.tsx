import { Library, Mic, Search } from 'lucide-react';
import { useState } from 'react';
import type { AppRoute } from '../types/whisperx';

interface TranscriptLibraryPageProps {
  onNavigate: (route: AppRoute) => void;
}

export function TranscriptLibraryPage({ onNavigate }: TranscriptLibraryPageProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [filter, setFilter] = useState<'all' | 'corrected' | 'raw'>('all');

  return (
    <div className="space-y-8">
      <div className="flex flex-col justify-between gap-4 border-b border-white/8 pb-6 sm:flex-row sm:items-end">
        <div>
          <p className="text-xs font-medium text-[#FF2D55]">Archive</p>
          <h1 className="mt-1.5 font-display text-2xl font-bold tracking-tight text-white">
            Transcript Library
          </h1>
          <p className="mt-1.5 text-sm text-[#A1A1AA]">
            Browse, filter, and open lecture transcripts stored in your Supabase workspace.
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

      {/* Filter & Search Bar */}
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
            placeholder="Search transcripts by title or course..."
            aria-label="Search transcripts"
            className="w-full rounded-lg border border-white/10 bg-[#14141D] py-2 pl-9 pr-3 text-sm text-white placeholder-[#A1A1AA]/50 focus:border-[#FF2D55] focus:outline-none"
          />
        </div>

        <div className="flex items-center gap-1 rounded-lg bg-[#14141D] p-1 border border-white/8">
          {(
            [
              { id: 'all', label: 'All' },
              { id: 'corrected', label: 'AI-Corrected' },
              { id: 'raw', label: 'Raw Only' },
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

      {/* Honest Empty State */}
      <div className="flex flex-col items-center justify-center rounded-xl border border-white/8 bg-[#191923] px-6 py-16 text-center">
        <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-white/10 bg-[#14141D]">
          <Library className="h-5 w-5 text-[#A1A1AA]" aria-hidden="true" />
        </div>
        <h2 className="mt-4 font-display text-base font-semibold text-white">
          Your transcript library is empty
        </h2>
        <p className="mt-1.5 max-w-md text-xs leading-relaxed text-[#A1A1AA]">
          {searchQuery
            ? `No stored transcripts match "${searchQuery}". `
            : ''}
          Transcripts created via Groq Whisper (Phase 5) and Gemini correction (Phase 6) will be
          listed here with timestamps, word counts, and export shortcuts.
        </p>
      </div>
    </div>
  );
}
