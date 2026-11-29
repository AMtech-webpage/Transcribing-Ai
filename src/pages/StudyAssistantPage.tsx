import { BookOpen, HelpCircle, Layers, ListChecks, Send } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import type { AppRoute } from '../types/whisperx';

interface StudyAssistantPageProps {
  onNavigate: (route: AppRoute) => void;
}

type StudyTab = 'summary' | 'notes' | 'flashcards' | 'questions';

export function StudyAssistantPage({ onNavigate }: StudyAssistantPageProps) {
  const [activeTab, setActiveTab] = useState<StudyTab>('summary');
  const [question, setQuestion] = useState('');
  const [notice, setNotice] = useState<string | null>(null);

  const handleAsk = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!question.trim()) return;
    setNotice(
      'Transcript-grounded Q&A connects to Gemini via Supabase Edge Functions in Phase 7. Select a transcribed lecture first so answers cite lecture material vs external knowledge.'
    );
    setQuestion('');
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col justify-between gap-4 border-b border-white/8 pb-6 sm:flex-row sm:items-end">
        <div>
          <p className="text-xs font-medium text-[#FF2D55]">Gemini Study Engine</p>
          <h1 className="mt-1.5 font-display text-2xl font-bold tracking-tight text-white">
            AI Study Assistant
          </h1>
          <p className="mt-1.5 text-sm text-[#A1A1AA]">
            Generate lecture summaries, definitions, flashcards, and practice questions strictly
            grounded in your transcript.
          </p>
        </div>

        <button
          type="button"
          onClick={() => onNavigate('library')}
          className="rounded-lg border border-white/12 bg-[#14141D] px-4 py-2 text-xs font-medium text-white hover:border-white/25 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          Select Lecture Transcript
        </button>
      </div>

      {/* Study Material Tabs */}
      <div className="flex flex-wrap items-center gap-1 rounded-lg border border-white/8 bg-[#14141D] p-1 w-fit">
        {(
          [
            { id: 'summary', label: 'Lecture Summary', icon: BookOpen },
            { id: 'notes', label: 'Study Notes & Terms', icon: ListChecks },
            { id: 'flashcards', label: 'Flashcards', icon: Layers },
            { id: 'questions', label: 'Practice Questions', icon: HelpCircle },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex items-center gap-2 rounded-md px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                activeTab === tab.id
                  ? 'bg-[#191923] text-white border border-white/10'
                  : 'text-[#A1A1AA] hover:text-white'
              }`}
            >
              <Icon className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Study Artifact Output Area */}
        <div className="rounded-xl border border-white/8 bg-[#191923] p-6 lg:col-span-7">
          <div className="border-b border-white/8 pb-4">
            <h2 className="font-display text-base font-semibold text-white capitalize">
              {activeTab === 'summary' && 'Structured Lecture Summary'}
              {activeTab === 'notes' && 'Detailed Notes, Definitions & Concepts'}
              {activeTab === 'flashcards' && 'Active Recall Flashcards'}
              {activeTab === 'questions' && 'Exam Practice Questions'}
            </h2>
            <p className="mt-0.5 text-xs text-[#A1A1AA]">
              Grounded in the selected transcript · Phase 7 Gemini integration
            </p>
          </div>

          <div className="flex flex-col items-center justify-center py-16 text-center">
            <BookOpen className="h-6 w-6 text-[#A1A1AA]" aria-hidden="true" />
            <p className="mt-3 text-xs font-medium text-white">No active lecture selected</p>
            <p className="mt-1.5 max-w-sm text-xs leading-relaxed text-[#A1A1AA]">
              Once a lecture is transcribed, WHISPERX will extract topics, definitions, examples,
              and revision cards without inventing unsupported claims.
            </p>
          </div>
        </div>

        {/* Ask Questions About Lecture */}
        <div className="flex flex-col justify-between rounded-xl border border-white/8 bg-[#191923] p-6 lg:col-span-5">
          <div>
            <div className="border-b border-white/8 pb-4">
              <h2 className="font-display text-base font-semibold text-white">
                Ask About the Lecture
              </h2>
              <p className="mt-0.5 text-xs text-[#A1A1AA]">
                Primary source: transcript · External knowledge clearly labeled
              </p>
            </div>

            <div className="py-10 text-center">
              <p className="text-xs leading-relaxed text-[#A1A1AA]">
                Ask questions about any concept, formula, or definition covered in the lecture. If
                the transcript does not cover the answer, the assistant explicitly flags external
                explanation.
              </p>
            </div>

            {notice && (
              <div
                role="status"
                className="mb-4 rounded-lg border border-white/10 bg-[#14141D] p-3 text-xs leading-relaxed text-[#A1A1AA]"
              >
                {notice}
              </div>
            )}
          </div>

          <form onSubmit={handleAsk} className="flex items-center gap-2 border-t border-white/8 pt-4">
            <input
              type="text"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="Ask a question about this lecture..."
              aria-label="Ask a question about this lecture"
              className="flex-1 rounded-lg border border-white/10 bg-[#14141D] px-3.5 py-2 text-xs text-white placeholder-[#A1A1AA]/50 focus:border-[#FF2D55] focus:outline-none"
            />
            <button
              type="submit"
              aria-label="Send lecture question"
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-[#FF2D55] text-white hover:bg-[#E02448] transition-colors shrink-0 cursor-pointer"
            >
              <Send className="h-4 w-4" aria-hidden="true" />
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
