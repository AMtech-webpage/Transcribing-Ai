import {
  AlertCircle,
  BookOpen,
  HelpCircle,
  Layers,
  ListChecks,
  Loader2,
  Send,
  Sparkles,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import {
  askLectureQuestionWithGemini,
  fetchUserWorkspaceData,
  generateStudyMaterialsWithGemini,
  summarizeLectureWithGemini,
  type LectureSummaryResult,
  type StudyMaterialResult,
} from '../services/whisperxApi';
import type { AISummary, AppRoute, StudyNote, Transcript } from '../types/whisperx';

interface StudyAssistantPageProps {
  selectedTranscriptId: string | null;
  onSelectTranscript: (id: string) => void;
  onNavigate: (route: AppRoute) => void;
}

type StudyTab = 'summary' | 'notes' | 'flashcards' | 'questions';

interface ChatMessage {
  role: 'user' | 'assistant';
  text: string;
}

export function StudyAssistantPage({
  selectedTranscriptId,
  onSelectTranscript,
  onNavigate,
}: StudyAssistantPageProps) {
  const [transcripts, setTranscripts] = useState<Transcript[]>([]);
  const [savedSummaries, setSavedSummaries] = useState<AISummary[]>([]);
  const [savedNotes, setSavedNotes] = useState<StudyNote[]>([]);
  const [loading, setLoading] = useState(true);

  const [activeTab, setActiveTab] = useState<StudyTab>('summary');
  const [generating, setGenerating] = useState(false);
  const [asking, setAsking] = useState(false);
  const generatingRef = useRef(false);
  const askingRef = useRef(false);

  const [liveSummary, setLiveSummary] = useState<LectureSummaryResult | null>(null);
  const [liveStudyMaterial, setLiveStudyMaterial] = useState<StudyMaterialResult | null>(null);
  const [revealedCards, setRevealedCards] = useState<Record<number, boolean>>({});
  const [revealedAnswers, setRevealedAnswers] = useState<Record<number, boolean>>({});

  const [question, setQuestion] = useState('');
  const [chatHistory, setChatHistory] = useState<ChatMessage[]>([]);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const loadStudyWorkspace = useCallback(async () => {
    setLoading(true);
    setErrorMessage(null);
    try {
      const data = await fetchUserWorkspaceData();
      setTranscripts(data.transcripts);
      setSavedSummaries(data.summaries);
      setSavedNotes(data.studyNotes);

      const target =
        data.transcripts.find((t) => t.id === selectedTranscriptId) ?? data.transcripts[0] ?? null;
      if (target && target.id !== selectedTranscriptId) {
        onSelectTranscript(target.id);
      }
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to load study materials.');
    } finally {
      setLoading(false);
    }
  }, [selectedTranscriptId, onSelectTranscript]);

  useEffect(() => {
    void loadStudyWorkspace();
  }, [loadStudyWorkspace]);

  const activeTranscript =
    transcripts.find((t) => t.id === selectedTranscriptId) ?? transcripts[0] ?? null;

  const existingSummary = activeTranscript
    ? savedSummaries.find((s) => s.transcript_id === activeTranscript.id) ?? null
    : null;

  const existingNotes = activeTranscript
    ? savedNotes.filter((n) => n.transcript_id === activeTranscript.id)
    : [];

  const transcriptTextForAi = activeTranscript
    ? (activeTranscript.corrected_text || activeTranscript.raw_text).trim()
    : '';

  const handleGenerate = async () => {
    if (!activeTranscript || !transcriptTextForAi || generatingRef.current) return;
    generatingRef.current = true;
    setGenerating(true);
    setErrorMessage(null);

    try {
      if (activeTab === 'summary') {
        const res = await summarizeLectureWithGemini({
          transcriptId: activeTranscript.id,
          title: activeTranscript.title,
          transcriptText: transcriptTextForAi,
        });
        setLiveSummary(res);
      } else {
        const noteType =
          activeTab === 'notes'
            ? 'detailed_notes'
            : activeTab === 'flashcards'
            ? 'flashcards'
            : 'practice_questions';

        const res = await generateStudyMaterialsWithGemini({
          transcriptId: activeTranscript.id,
          title: activeTranscript.title,
          transcriptText: transcriptTextForAi,
          noteType,
        });
        setLiveStudyMaterial(res);
        setRevealedCards({});
        setRevealedAnswers({});
      }
      await loadStudyWorkspace();
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Failed to generate study materials with Gemini.'
      );
    } finally {
      generatingRef.current = false;
      setGenerating(false);
    }
  };

  const handleAsk = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!question.trim() || !activeTranscript || !transcriptTextForAi || askingRef.current) return;

    askingRef.current = true;
    const userQuestion = question.trim();
    setQuestion('');
    setErrorMessage(null);
    const nextHistory: ChatMessage[] = [...chatHistory, { role: 'user', text: userQuestion }];
    setChatHistory(nextHistory);
    setAsking(true);

    try {
      const res = await askLectureQuestionWithGemini({
        title: activeTranscript.title,
        transcriptText: transcriptTextForAi,
        question: userQuestion,
        history: chatHistory,
      });
      setChatHistory([...nextHistory, { role: 'assistant', text: res.answer }]);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Unable to answer question right now.'
      );
    } finally {
      askingRef.current = false;
      setAsking(false);
    }
  };

  // Resolve active material for notes/flashcards/questions from either live run or persisted DB row
  const matchingSavedNote = existingNotes.find((n) =>
    activeTab === 'notes'
      ? n.note_type === 'detailed_notes'
      : activeTab === 'flashcards'
      ? n.note_type === 'flashcards'
      : n.note_type === 'practice_questions'
  );
  const studyContent =
    liveStudyMaterial ??
    (matchingSavedNote ? (matchingSavedNote.content_json as StudyMaterialResult) : null);

  if (loading) {
    return (
      <div className="flex items-center justify-center rounded-xl border border-white/8 bg-[#191923] py-20 text-xs text-[#A1A1AA]">
        <Loader2 className="mr-2 h-4 w-4 animate-spin text-[#FF2D55]" aria-hidden="true" />
        <span>Loading AI Study Assistant...</span>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <div className="flex flex-col justify-between gap-4 border-b border-white/8 pb-6 sm:flex-row sm:items-end">
        <div>
          <p className="text-xs font-medium text-[#FF2D55]">Study Workspace</p>
          <h1 className="mt-1.5 font-display text-2xl font-bold tracking-tight text-white">
            AI Study Assistant
          </h1>
          <p className="mt-1.5 text-sm text-[#A1A1AA]">
            Generate lecture summaries, definitions, revision notes, and practice questions from
            your saved transcripts.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          {transcripts.length > 0 && activeTranscript && (
            <select
              value={activeTranscript.id}
              onChange={(e) => {
                onSelectTranscript(e.target.value);
                setLiveSummary(null);
                setLiveStudyMaterial(null);
                setChatHistory([]);
              }}
              aria-label="Select lecture transcript"
              className="max-w-[260px] rounded-lg border border-white/12 bg-[#14141D] px-3 py-2 text-xs text-white focus:border-[#FF2D55] focus:outline-none"
            >
              {transcripts.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.title}
                </option>
              ))}
            </select>
          )}

          <button
            type="button"
            onClick={() => onNavigate('library')}
            className="rounded-lg border border-white/12 bg-[#14141D] px-4 py-2 text-xs font-medium text-white hover:border-white/25 transition-colors whitespace-nowrap cursor-pointer"
          >
            Transcript Library
          </button>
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

      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-1 rounded-lg border border-white/8 bg-[#14141D] p-1">
          {(
            [
              { id: 'summary', label: 'Lecture Summary', icon: BookOpen },
              { id: 'notes', label: 'Notes & Definitions', icon: ListChecks },
              { id: 'flashcards', label: 'Revision Cards', icon: Layers },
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

        {activeTranscript && (
          <button
            type="button"
            disabled={generating || !transcriptTextForAi}
            onClick={() => void handleGenerate()}
            className="inline-flex items-center gap-2 rounded-lg bg-[#FF2D55] px-4 py-2 text-xs font-semibold text-white hover:bg-[#E02448] transition-colors cursor-pointer disabled:opacity-60"
          >
            {generating ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>
              {generating
                ? 'Generating...'
                : activeTab === 'summary'
                ? 'Summarise Lecture'
                : 'Generate with Gemini'}
            </span>
          </button>
        )}
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Study Artifact Output Area */}
        <div className="rounded-xl border border-white/8 bg-[#191923] p-6 lg:col-span-7">
          <div className="border-b border-white/8 pb-4">
            <h2 className="font-display text-base font-semibold text-white">
              {activeTab === 'summary' && 'Lecture Summary'}
              {activeTab === 'notes' && 'Organised Notes & Key Definitions'}
              {activeTab === 'flashcards' && 'Active Recall Cards'}
              {activeTab === 'questions' && 'Revision Practice Questions'}
            </h2>
            <p className="mt-0.5 text-xs text-[#A1A1AA]">
              {activeTranscript
                ? `Source: ${activeTranscript.title}`
                : 'Generated strictly from the selected lecture transcript'}
            </p>
          </div>

          {!activeTranscript ? (
            <div className="flex flex-col items-center justify-center py-16 text-center">
              <BookOpen className="h-6 w-6 text-[#A1A1AA]" aria-hidden="true" />
              <p className="mt-3 text-xs font-medium text-white">No transcripts available</p>
              <p className="mt-1.5 max-w-sm text-xs leading-relaxed text-[#A1A1AA]">
                Record or upload a lecture first, then return here to generate summaries, flashcards,
                and practice questions.
              </p>
            </div>
          ) : activeTab === 'summary' ? (
            liveSummary || existingSummary ? (
              <div className="mt-5 space-y-6 text-xs leading-relaxed">
                {liveSummary ? (
                  <>
                    <div>
                      <h3 className="font-display text-sm font-semibold text-white">
                        Short Summary
                      </h3>
                      <p className="mt-2 text-[#A1A1AA]">{liveSummary.shortSummary}</p>
                    </div>
                    <div>
                      <h3 className="font-display text-sm font-semibold text-white">
                        Detailed Summary
                      </h3>
                      <p className="mt-2 whitespace-pre-line text-[#A1A1AA]">
                        {liveSummary.detailedSummary}
                      </p>
                    </div>
                  </>
                ) : (
                  <div>
                    <h3 className="font-display text-sm font-semibold text-white">Summary</h3>
                    <p className="mt-2 whitespace-pre-line text-[#A1A1AA]">
                      {existingSummary?.summary_text}
                    </p>
                  </div>
                )}

                {(liveSummary?.keyConcepts ?? existingSummary?.key_concepts ?? []).length > 0 && (
                  <div className="border-t border-white/8 pt-4">
                    <h3 className="font-display text-sm font-semibold text-white">
                      Key Concepts & Definitions
                    </h3>
                    <dl className="mt-3 space-y-2.5">
                      {(liveSummary?.keyConcepts ?? existingSummary?.key_concepts ?? []).map(
                        (item, idx) => (
                          <div
                            key={idx}
                            className="rounded-lg border border-white/6 bg-[#14141D] p-3"
                          >
                            <dt className="font-semibold text-white">{item.term}</dt>
                            <dd className="mt-1 text-[#A1A1AA]">{item.definition}</dd>
                          </div>
                        )
                      )}
                    </dl>
                  </div>
                )}
              </div>
            ) : (
              <div className="flex flex-col items-center justify-center py-16 text-center">
                <Sparkles className="h-6 w-6 text-[#A1A1AA]" aria-hidden="true" />
                <p className="mt-3 text-xs font-medium text-white">Ready to summarise</p>
                <p className="mt-1.5 max-w-sm text-xs text-[#A1A1AA]">
                  Click Summarise Lecture above to extract key points, definitions, and a structured
                  summary.
                </p>
              </div>
            )
          ) : studyContent ? (
            <div className="mt-5 space-y-6 text-xs">
              {activeTab === 'notes' &&
                studyContent.sections?.map((sec, idx) => (
                  <div key={idx} className="rounded-lg border border-white/6 bg-[#14141D] p-4">
                    <h3 className="font-display text-sm font-semibold text-white">{sec.heading}</h3>
                    <ul className="mt-2 list-disc space-y-1.5 pl-4 text-[#A1A1AA]">
                      {sec.bullets.map((b, bIdx) => (
                        <li key={bIdx}>{b}</li>
                      ))}
                    </ul>
                  </div>
                ))}

              {activeTab === 'flashcards' && (
                <div className="grid gap-3 sm:grid-cols-2">
                  {studyContent.flashcards?.map((card, idx) => {
                    const flipped = Boolean(revealedCards[idx]);
                    return (
                      <button
                        key={idx}
                        type="button"
                        onClick={() =>
                          setRevealedCards((prev) => ({ ...prev, [idx]: !prev[idx] }))
                        }
                        className="flex min-h-[120px] flex-col justify-between rounded-lg border border-white/10 bg-[#14141D] p-4 text-left hover:border-[#FF2D55]/50 transition-colors cursor-pointer"
                      >
                        <span className="font-mono text-[11px] text-[#FF2D55]">
                          {flipped ? 'Answer' : `Card ${idx + 1} · Click to reveal`}
                        </span>
                        <p className="mt-2 text-xs leading-relaxed text-white">
                          {flipped ? card.back : card.front}
                        </p>
                      </button>
                    );
                  })}
                </div>
              )}

              {activeTab === 'questions' && (
                <div className="space-y-4">
                  {studyContent.practiceQuestions?.map((pq, idx) => {
                    const show = Boolean(revealedAnswers[idx]);
                    return (
                      <div key={idx} className="rounded-lg border border-white/8 bg-[#14141D] p-4">
                        <p className="font-medium text-white">
                          {idx + 1}. {pq.question}
                        </p>
                        {pq.options && pq.options.length > 0 && (
                          <ul className="mt-2 space-y-1 pl-3 text-[#A1A1AA]">
                            {pq.options.map((opt, oIdx) => (
                              <li key={oIdx}>• {opt}</li>
                            ))}
                          </ul>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            setRevealedAnswers((prev) => ({ ...prev, [idx]: !prev[idx] }))
                          }
                          className="mt-3 text-xs font-medium text-[#FF2D55] hover:underline cursor-pointer"
                        >
                          {show ? 'Hide Answer' : 'Show Answer'}
                        </button>
                        {show && (
                          <div className="mt-2 border-t border-white/8 pt-2 text-[#A1A1AA]">
                            <p className="font-semibold text-white">Answer: {pq.answer}</p>
                            <p className="mt-1">{pq.explanation}</p>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          ) : (
            <div className="flex flex-col items-center justify-center py-16 text-center">
              <BookOpen className="h-6 w-6 text-[#A1A1AA]" aria-hidden="true" />
              <p className="mt-3 text-xs font-medium text-white">No materials generated yet</p>
              <p className="mt-1.5 max-w-sm text-xs text-[#A1A1AA]">
                Click Generate with Gemini above to build structured study materials for this tab.
              </p>
            </div>
          )}
        </div>

        {/* Ask Questions About Lecture */}
        <div className="flex flex-col justify-between rounded-xl border border-white/8 bg-[#191923] p-6 lg:col-span-5">
          <div className="flex flex-1 flex-col">
            <div className="border-b border-white/8 pb-4">
              <h2 className="font-display text-base font-semibold text-white">
                Ask About This Lecture
              </h2>
              <p className="mt-0.5 text-xs text-[#A1A1AA]">
                Answers cite your lecture transcript first
              </p>
            </div>

            <div className="my-4 flex-1 space-y-3 max-h-[380px] overflow-y-auto pr-1">
              {chatHistory.length === 0 ? (
                <div className="py-10 text-center">
                  <p className="text-xs leading-relaxed text-[#A1A1AA]">
                    Ask questions about any concept, formula, or definition covered in class. Any
                    additional background explanation beyond the transcript is clearly marked.
                  </p>
                </div>
              ) : (
                chatHistory.map((msg, idx) => (
                  <div
                    key={idx}
                    className={`rounded-lg p-3 text-xs leading-relaxed ${
                      msg.role === 'user'
                        ? 'ml-6 bg-[#FF2D55]/15 border border-[#FF2D55]/30 text-white'
                        : 'mr-6 bg-[#14141D] border border-white/8 text-[#A1A1AA]'
                    }`}
                  >
                    <p className="mb-1 font-semibold text-white">
                      {msg.role === 'user' ? 'You' : 'WHISPERX Assistant'}
                    </p>
                    <p className="whitespace-pre-line">{msg.text}</p>
                  </div>
                ))
              )}

              {asking && (
                <div className="flex items-center gap-2 text-xs text-[#A1A1AA]">
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-[#FF2D55]" aria-hidden="true" />
                  <span>Reviewing lecture transcript...</span>
                </div>
              )}
            </div>
          </div>

          <form onSubmit={handleAsk} className="flex items-center gap-2 border-t border-white/8 pt-4">
            <input
              type="text"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              disabled={!activeTranscript || asking}
              placeholder={
                activeTranscript
                  ? 'Ask a question about this lecture...'
                  : 'Select a transcript first...'
              }
              aria-label="Ask a question about this lecture"
              className="flex-1 rounded-lg border border-white/10 bg-[#14141D] px-3.5 py-2 text-xs text-white placeholder-[#A1A1AA]/50 focus:border-[#FF2D55] focus:outline-none disabled:opacity-50"
            />
            <button
              type="submit"
              disabled={!activeTranscript || asking || !question.trim()}
              aria-label="Send lecture question"
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-[#FF2D55] text-white hover:bg-[#E02448] transition-colors shrink-0 cursor-pointer disabled:opacity-50"
            >
              <Send className="h-4 w-4" aria-hidden="true" />
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
