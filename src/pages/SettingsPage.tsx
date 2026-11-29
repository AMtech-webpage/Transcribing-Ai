import {
  AlertCircle,
  AlertTriangle,
  BookMarked,
  CheckCircle2,
  Loader2,
  Moon,
  Plus,
  RotateCcw,
  Save,
  Server,
  Sun,
  Trash2,
} from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { DEFAULT_SETTINGS } from '../config/whisperx';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import {
  checkGeminiEdgeHealth,
  deleteCourseVocabulary,
  fetchCourseVocabularies,
  upsertCourseVocabulary,
} from '../services/whisperxApi';
import type { CourseVocabulary, WhisperXSettings } from '../types/whisperx';

interface SettingsPageProps {
  settings: WhisperXSettings;
  onSaveSettings: (next: WhisperXSettings) => void;
}

export function SettingsPage({ settings, onSaveSettings }: SettingsPageProps) {
  const { user } = useAuth();
  const { theme, setTheme } = useTheme();
  const [draft, setDraft] = useState<WhisperXSettings>(settings);
  const [showLiveCostWarning, setShowLiveCostWarning] = useState(false);
  const [savedBanner, setSavedBanner] = useState(false);
  const [checkingHealth, setCheckingHealth] = useState(false);
  const [healthError, setHealthError] = useState<string | null>(null);
  const [healthResult, setHealthResult] = useState<{
    ok: boolean;
    geminiApiKeyConfigured: boolean;
    deepgramApiKeyConfigured: boolean;
    transcriptionModel: string;
    intelligenceModel: string;
  } | null>(null);

  const [vocabularies, setVocabularies] = useState<CourseVocabulary[]>([]);
  const [vocabCourseName, setVocabCourseName] = useState('');
  const [vocabLecturers, setVocabLecturers] = useState('');
  const [vocabTerms, setVocabTerms] = useState('');
  const [savingVocab, setSavingVocab] = useState(false);
  const [vocabMessage, setVocabMessage] = useState<string | null>(null);
  const [vocabError, setVocabError] = useState<string | null>(null);

  const loadVocabularies = useCallback(async () => {
    try {
      const list = await fetchCourseVocabularies();
      setVocabularies(list);
    } catch {
      // Ignore if migration hasn't run yet
    }
  }, []);

  useEffect(() => {
    void loadVocabularies();
  }, [loadVocabularies]);

  useEffect(() => {
    if (!showLiveCostWarning) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowLiveCostWarning(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [showLiveCostWarning]);

  const handleSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    onSaveSettings(draft);
    setSavedBanner(true);
    setTimeout(() => setSavedBanner(false), 3000);
  };

  const handleReset = () => {
    setDraft(DEFAULT_SETTINGS);
    onSaveSettings(DEFAULT_SETTINGS);
    setSavedBanner(true);
    setTimeout(() => setSavedBanner(false), 3000);
  };

  const handleCheckEdgeHealth = async () => {
    setCheckingHealth(true);
    setHealthError(null);
    try {
      const res = await checkGeminiEdgeHealth();
      setHealthResult(res);
    } catch (err) {
      setHealthResult(null);
      setHealthError(
        err instanceof Error
          ? err.message
          : 'Unable to reach Supabase Edge Functions. Confirm they are deployed.'
      );
    } finally {
      setCheckingHealth(false);
    }
  };

  const splitVocabInput = (raw: string) =>
    raw
      .split(/[\n,;]+/)
      .map((item) => item.trim())
      .filter(Boolean);

  const handleSaveCourseVocabulary = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!user) return;
    if (!vocabCourseName.trim()) {
      setVocabError('Enter a course code or title (e.g., CSC 301).');
      return;
    }

    setSavingVocab(true);
    setVocabError(null);
    setVocabMessage(null);
    try {
      const saved = await upsertCourseVocabulary({
        userId: user.id,
        courseName: vocabCourseName,
        lecturerNames: splitVocabInput(vocabLecturers),
        terms: splitVocabInput(vocabTerms),
      });
      setVocabularies((prev) => [saved, ...prev.filter((v) => v.id !== saved.id)]);
      setVocabCourseName('');
      setVocabLecturers('');
      setVocabTerms('');
      setVocabMessage(`Saved custom vocabulary for "${saved.course_name}".`);
      setTimeout(() => setVocabMessage(null), 3500);
    } catch (err) {
      setVocabError(err instanceof Error ? err.message : 'Unable to save course vocabulary.');
    } finally {
      setSavingVocab(false);
    }
  };

  const handleEditVocabulary = (item: CourseVocabulary) => {
    setVocabCourseName(item.course_name);
    setVocabLecturers(item.lecturer_names.join(', '));
    setVocabTerms(item.terms.join(', '));
    setVocabMessage(null);
    setVocabError(null);
  };

  const handleDeleteVocabulary = async (id: string) => {
    setVocabError(null);
    try {
      await deleteCourseVocabulary(id);
      setVocabularies((prev) => prev.filter((v) => v.id !== id));
    } catch (err) {
      setVocabError(err instanceof Error ? err.message : 'Unable to delete course vocabulary.');
    }
  };

  return (
    <div className="space-y-8">
      <div className="border-b border-white/8 pb-6">
        <p className="text-xs font-medium text-[#FF2D55]">Preferences</p>
        <h1 className="mt-1.5 font-display text-2xl font-bold tracking-tight text-white">
          Settings
        </h1>
        <p className="mt-1.5 text-sm text-[#A1A1AA]">
          Customise your appearance, transcription defaults, export format, and recording safeguards.
        </p>
      </div>

      <div className="rounded-xl border border-white/8 bg-[#191923] p-6">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <h2 className="font-display text-base font-semibold text-white">Appearance</h2>
            <p className="mt-0.5 text-xs text-[#A1A1AA]">
              Switch WHISPERX between crisp White Mode and Dark Mode across all pages.
            </p>
          </div>
          <div
            role="group"
            aria-label="Theme mode"
            className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-[#14141D] p-1 self-start sm:self-auto"
          >
            <button
              type="button"
              onClick={() => setTheme('light')}
              className={`inline-flex items-center gap-2 rounded-md px-3.5 py-2 text-xs font-medium transition-colors cursor-pointer ${
                theme === 'light'
                  ? 'bg-[#FF2D55] text-white'
                  : 'text-[#A1A1AA] hover:text-white'
              }`}
            >
              <Sun className="h-3.5 w-3.5" aria-hidden="true" />
              <span>White Mode</span>
            </button>
            <button
              type="button"
              onClick={() => setTheme('dark')}
              className={`inline-flex items-center gap-2 rounded-md px-3.5 py-2 text-xs font-medium transition-colors cursor-pointer ${
                theme === 'dark'
                  ? 'bg-[#FF2D55] text-white'
                  : 'text-[#A1A1AA] hover:text-white'
              }`}
            >
              <Moon className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Dark Mode</span>
            </button>
          </div>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="space-y-6">
        <div className="rounded-xl border border-white/8 bg-[#191923] p-6 space-y-6">
          <div className="border-b border-white/8 pb-4">
            <h2 className="font-display text-base font-semibold text-white">
              Transcription & Export Defaults
            </h2>
            <p className="mt-0.5 text-xs text-[#A1A1AA]">
              Choose your preferred language and default download format
            </p>
          </div>

          <div className="grid gap-6 sm:grid-cols-2">
            <div>
              <label htmlFor="default-language" className="block text-xs font-medium text-white">
                Primary Lecture Language
              </label>
              <select
                id="default-language"
                value={draft.defaultLanguage}
                onChange={(e) => setDraft({ ...draft, defaultLanguage: e.target.value })}
                className="mt-1.5 w-full rounded-lg border border-white/10 bg-[#14141D] px-3.5 py-2.5 text-sm text-white focus:border-[#FF2D55] focus:outline-none"
              >
                <option value="en">English</option>
                <option value="es">Spanish</option>
                <option value="fr">French</option>
                <option value="de">German</option>
                <option value="pt">Portuguese</option>
                <option value="auto">Auto-detect</option>
              </select>
            </div>

            <div>
              <label htmlFor="export-format" className="block text-xs font-medium text-white">
                Default Export Format
              </label>
              <select
                id="export-format"
                value={draft.exportFormat}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    exportFormat: e.target.value as WhisperXSettings['exportFormat'],
                  })
                }
                className="mt-1.5 w-full rounded-lg border border-white/10 bg-[#14141D] px-3.5 py-2.5 text-sm text-white focus:border-[#FF2D55] focus:outline-none"
              >
                <option value="pdf">PDF Document (.pdf)</option>
                <option value="docx">Word Document (.docx)</option>
                <option value="txt">Plain Text (.txt)</option>
              </select>
            </div>
          </div>

          <div className="space-y-3 border-t border-white/8 pt-5">
            <label className="flex items-center justify-between gap-4 cursor-pointer">
              <div>
                <p className="text-xs font-medium text-white">
                  Automatically proofread transcripts after transcription
                </p>
                <p className="text-[11px] text-[#A1A1AA]">
                  Fixes grammar and punctuation while keeping technical terminology intact.
                </p>
              </div>
              <input
                type="checkbox"
                checked={draft.autoCorrectAfterTranscription}
                onChange={(e) =>
                  setDraft({ ...draft, autoCorrectAfterTranscription: e.target.checked })
                }
                className="h-4 w-4 accent-[#FF2D55]"
              />
            </label>

            <label className="flex items-center justify-between gap-4 cursor-pointer">
              <div>
                <p className="text-xs font-medium text-white">
                  Warn before closing tab during an active recording
                </p>
                <p className="text-[11px] text-[#A1A1AA]">
                  Helps prevent accidental interruption while capturing a lecture.
                </p>
              </div>
              <input
                type="checkbox"
                checked={draft.warnOnTabCloseWhileRecording}
                onChange={(e) =>
                  setDraft({ ...draft, warnOnTabCloseWhileRecording: e.target.checked })
                }
                className="h-4 w-4 accent-[#FF2D55]"
              />
            </label>

            <label className="flex items-center justify-between gap-4 cursor-pointer">
              <div>
                <p className="text-xs font-medium text-white">
                  Enable live transcription during recording
                </p>
                <p className="text-[11px] text-[#A1A1AA]">
                  Streams speech phrases while recording. Keep disabled to transcribe the full
                  recording once stopped.
                </p>
              </div>
              <input
                type="checkbox"
                checked={draft.enableLiveTranscription}
                onChange={(e) => {
                  if (e.target.checked) {
                    setShowLiveCostWarning(true);
                  } else {
                    setDraft({ ...draft, enableLiveTranscription: false });
                  }
                }}
                className="h-4 w-4 accent-[#FF2D55]"
              />
            </label>
          </div>
        </div>

        {savedBanner && (
          <div
            role="status"
            className="flex items-center gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-xs text-emerald-300"
          >
            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Preferences saved for this session.</span>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-end gap-3">
          <button
            type="button"
            onClick={handleReset}
            className="inline-flex items-center gap-2 rounded-lg border border-white/10 bg-[#14141D] px-4 py-2 text-xs font-medium text-white hover:border-white/25 transition-colors cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Reset Defaults</span>
          </button>

          <button
            type="submit"
            className="inline-flex items-center gap-2 rounded-lg bg-[#FF2D55] px-4 py-2 text-xs font-semibold text-white hover:bg-[#E02448] transition-colors cursor-pointer"
          >
            <Save className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Save Preferences</span>
          </button>
        </div>
      </form>

      <div className="rounded-xl border border-white/8 bg-[#191923] p-6 space-y-5">
        <div className="flex items-start gap-3 border-b border-white/8 pb-4">
          <BookMarked className="mt-0.5 h-4 w-4 shrink-0 text-[#FF2D55]" aria-hidden="true" />
          <div>
            <h2 className="font-display text-base font-semibold text-white">
              Course Vocabularies (Nigerian English & Terminology)
            </h2>
            <p className="mt-0.5 text-xs text-[#A1A1AA]">
              Save lecturer names, course codes, scientific terms, and Nigerian expressions per
              course. Saved terms are automatically sent to Deepgram Nova-3 and Gemini proofreading.
            </p>
          </div>
        </div>

        <form onSubmit={handleSaveCourseVocabulary} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="settings-vocab-course" className="block text-xs font-medium text-white">
                Course Title or Code
              </label>
              <input
                id="settings-vocab-course"
                type="text"
                value={vocabCourseName}
                onChange={(e) => setVocabCourseName(e.target.value)}
                placeholder="e.g., CSC 301 — Operating Systems"
                className="mt-1.5 w-full rounded-lg border border-white/10 bg-[#14141D] px-3.5 py-2 text-xs text-white placeholder-[#A1A1AA]/50 focus:border-[#FF2D55] focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="settings-vocab-lecturers"
                className="block text-xs font-medium text-white"
              >
                Lecturer Names
              </label>
              <input
                id="settings-vocab-lecturers"
                type="text"
                value={vocabLecturers}
                onChange={(e) => setVocabLecturers(e.target.value)}
                placeholder="e.g., Dr. Adebayo, Prof. Nwosu"
                className="mt-1.5 w-full rounded-lg border border-white/10 bg-[#14141D] px-3.5 py-2 text-xs text-white placeholder-[#A1A1AA]/50 focus:border-[#FF2D55] focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label htmlFor="settings-vocab-terms" className="block text-xs font-medium text-white">
              Technical Terms, Abbreviations & Local Expressions
            </label>
            <textarea
              id="settings-vocab-terms"
              rows={2}
              value={vocabTerms}
              onChange={(e) => setVocabTerms(e.target.value)}
              placeholder="e.g., semaphore, deadlock, carry-over, handout, screening, NYSC"
              className="mt-1.5 w-full resize-y rounded-lg border border-white/10 bg-[#14141D] px-3.5 py-2 text-xs text-white placeholder-[#A1A1AA]/50 focus:border-[#FF2D55] focus:outline-none"
            />
          </div>

          {vocabMessage && (
            <div
              role="status"
              className="flex items-center gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-300"
            >
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{vocabMessage}</span>
            </div>
          )}

          {vocabError && (
            <div
              role="alert"
              className="flex items-center gap-2 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-200"
            >
              <AlertCircle className="h-3.5 w-3.5 shrink-0 text-red-400" aria-hidden="true" />
              <span>{vocabError}</span>
            </div>
          )}

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={savingVocab}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#FF2D55] px-4 py-2 text-xs font-semibold text-white hover:bg-[#E02448] transition-colors cursor-pointer disabled:opacity-60"
            >
              {savingVocab ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span>{savingVocab ? 'Saving...' : 'Save Course Vocabulary'}</span>
            </button>
          </div>
        </form>

        {vocabularies.length > 0 && (
          <div className="space-y-2 border-t border-white/8 pt-4">
            <p className="text-xs font-medium text-[#A1A1AA]">
              Saved Courses ({vocabularies.length})
            </p>
            <div className="divide-y divide-white/8 rounded-lg border border-white/8 bg-[#14141D]">
              {vocabularies.map((item) => (
                <div
                  key={item.id}
                  className="flex flex-col justify-between gap-3 px-4 py-3 text-xs sm:flex-row sm:items-center"
                >
                  <div className="min-w-0">
                    <p className="font-semibold text-white">{item.course_name}</p>
                    <p className="mt-0.5 truncate text-[11px] text-[#A1A1AA]">
                      {item.lecturer_names.length > 0
                        ? `Lecturers: ${item.lecturer_names.join(', ')} · `
                        : ''}
                      {item.terms.length} term{item.terms.length === 1 ? '' : 's'}
                      {item.terms.length > 0 ? `: ${item.terms.slice(0, 6).join(', ')}` : ''}
                      {item.terms.length > 6 ? '...' : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleEditVocabulary(item)}
                      className="rounded-md border border-white/10 bg-[#191923] px-2.5 py-1 text-[11px] font-medium text-white hover:border-white/25 cursor-pointer"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDeleteVocabulary(item.id)}
                      aria-label={`Delete vocabulary for ${item.course_name}`}
                      className="rounded-md border border-white/10 bg-[#191923] p-1.5 text-[#A1A1AA] hover:text-red-400 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      <div className="rounded-xl border border-white/8 bg-[#191923] p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="font-display text-base font-semibold text-white">
              Server AI Configuration
            </h2>
            <p className="mt-0.5 text-xs text-[#A1A1AA]">
              AI credentials and model identifiers are managed securely via Supabase Edge Function
              secrets and are never stored in your browser.
            </p>
          </div>
          <button
            type="button"
            onClick={handleCheckEdgeHealth}
            disabled={checkingHealth}
            className="inline-flex items-center gap-2 rounded-lg border border-white/10 bg-[#14141D] px-3.5 py-2 text-xs font-medium text-white hover:border-white/25 disabled:opacity-60 transition-colors cursor-pointer"
          >
            {checkingHealth ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Server className="h-3.5 w-3.5 text-[#FF2D55]" aria-hidden="true" />
            )}
            <span>{checkingHealth ? 'Checking...' : 'Verify Edge Function'}</span>
          </button>
        </div>

        {healthError && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-lg border border-[#FF2D55]/30 bg-[#FF2D55]/10 px-4 py-3 text-xs text-[#FFB3C1]"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{healthError}</span>
          </div>
        )}

        {healthResult && (
          <div className="grid gap-3 rounded-lg border border-white/8 bg-[#14141D] p-4 sm:grid-cols-2 lg:grid-cols-4 text-xs">
            <div>
              <p className="text-[#A1A1AA]">Deepgram Secret (Audio)</p>
              <p
                className={`mt-1 font-medium ${
                  healthResult.deepgramApiKeyConfigured ? 'text-emerald-300' : 'text-[#FFB3C1]'
                }`}
              >
                {healthResult.deepgramApiKeyConfigured
                  ? 'Configured on Server'
                  : 'Missing DEEPGRAM_API_KEY'}
              </p>
            </div>
            <div>
              <p className="text-[#A1A1AA]">Gemini Secret (Intelligence)</p>
              <p
                className={`mt-1 font-medium ${
                  healthResult.geminiApiKeyConfigured ? 'text-emerald-300' : 'text-[#FFB3C1]'
                }`}
              >
                {healthResult.geminiApiKeyConfigured
                  ? 'Configured on Server'
                  : 'Missing GEMINI_API_KEY'}
              </p>
            </div>
            <div>
              <p className="text-[#A1A1AA]">Transcription Model</p>
              <p className="mt-1 font-mono text-white">{healthResult.transcriptionModel}</p>
            </div>
            <div>
              <p className="text-[#A1A1AA]">Intelligence Model</p>
              <p className="mt-1 font-mono text-white">{healthResult.intelligenceModel}</p>
            </div>
          </div>
        )}
      </div>

      {showLiveCostWarning && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
          onClick={() => setShowLiveCostWarning(false)}
        >
          <div
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="live-cost-warning-title"
            aria-describedby="live-cost-warning-desc"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-xl border border-amber-500/35 bg-[#191923] p-6 shadow-2xl space-y-4"
          >
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-amber-500/30 bg-amber-500/10">
                <AlertTriangle className="h-5 w-5 text-amber-400" aria-hidden="true" />
              </div>
              <div>
                <h3
                  id="live-cost-warning-title"
                  className="font-display text-base font-semibold text-white"
                >
                  Live Audio Streaming Cost Warning
                </h3>
                <p
                  id="live-cost-warning-desc"
                  className="mt-1.5 text-xs leading-relaxed text-[#A1A1AA]"
                >
                  Enabling live transcription continuously streams detected speech phrases to the
                  transcription API while you record. This consumes significantly more API credits,
                  rate quota, and network bandwidth than transcribing the complete lecture once after
                  stopping.
                </p>
              </div>
            </div>

            <div className="rounded-lg border border-white/8 bg-[#14141D] p-3 text-[11px] leading-relaxed text-[#A1A1AA]">
              For long lectures or conserving free-tier API usage, keep this disabled and transcribe
              after stopping the recording.
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setShowLiveCostWarning(false)}
                className="rounded-lg border border-white/12 bg-[#14141D] px-4 py-2 text-xs font-medium text-white hover:border-white/25 transition-colors cursor-pointer"
              >
                Keep Disabled
              </button>
              <button
                type="button"
                onClick={() => {
                  setDraft({ ...draft, enableLiveTranscription: true });
                  setShowLiveCostWarning(false);
                }}
                className="rounded-lg bg-[#FF2D55] px-4 py-2 text-xs font-semibold text-white hover:bg-[#E02448] transition-colors cursor-pointer"
              >
                Enable Live Transcription
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
