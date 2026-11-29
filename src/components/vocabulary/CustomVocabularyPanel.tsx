import {
  AlertCircle,
  BookMarked,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Loader2,
  Save,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  fetchCourseVocabularies,
  upsertCourseVocabulary,
} from '../../services/whisperxApi';
import type { CourseVocabulary } from '../../types/whisperx';

interface CustomVocabularyPanelProps {
  userId?: string;
  courseName: string;
  onCourseNameChange?: (name: string) => void;
  onKeytermsChange: (terms: string[]) => void;
  disabled?: boolean;
}

function parseTermsInput(raw: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of raw.split(/[\n,;]+/)) {
    const clean = part.trim().replace(/\s+/g, ' ');
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
  }
  return out;
}

export function CustomVocabularyPanel({
  userId,
  courseName,
  onCourseNameChange,
  onKeytermsChange,
  disabled = false,
}: CustomVocabularyPanelProps) {
  const [expanded, setExpanded] = useState(false);
  const [savedCourses, setSavedCourses] = useState<CourseVocabulary[]>([]);
  const [lecturerInput, setLecturerInput] = useState('');
  const [termsInput, setTermsInput] = useState('');
  const [lastSyncedCourseKey, setLastSyncedCourseKey] = useState('');

  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  const loadSaved = useCallback(async () => {
    try {
      const list = await fetchCourseVocabularies();
      setSavedCourses(list);
    } catch {
      // Non-blocking if vocabulary table is unavailable
    }
  }, []);

  useEffect(() => {
    void loadSaved();
  }, [loadSaved]);

  // Auto-load saved course vocabulary when courseName matches a saved entry
  useEffect(() => {
    const key = courseName.trim().toLowerCase();
    if (!key || key === lastSyncedCourseKey) return;

    const match = savedCourses.find((c) => c.course_name.trim().toLowerCase() === key);
    if (match) {
      setLecturerInput(match.lecturer_names.join(', '));
      setTermsInput(match.terms.join(', '));
      setLastSyncedCourseKey(key);
    }
  }, [courseName, savedCourses, lastSyncedCourseKey]);

  const mergedKeyterms = useMemo(() => {
    const combined: string[] = [];
    if (courseName.trim()) combined.push(courseName.trim());
    combined.push(...parseTermsInput(lecturerInput));
    combined.push(...parseTermsInput(termsInput));

    const seen = new Set<string>();
    const unique: string[] = [];
    for (const item of combined) {
      const key = item.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      unique.push(item);
    }
    return unique.slice(0, 100);
  }, [courseName, lecturerInput, termsInput]);

  useEffect(() => {
    onKeytermsChange(mergedKeyterms);
  }, [mergedKeyterms, onKeytermsChange]);

  const handleSelectSavedCourse = (selectedId: string) => {
    const chosen = savedCourses.find((c) => c.id === selectedId);
    if (!chosen) return;
    onCourseNameChange?.(chosen.course_name);
    setLecturerInput(chosen.lecturer_names.join(', '));
    setTermsInput(chosen.terms.join(', '));
    setLastSyncedCourseKey(chosen.course_name.trim().toLowerCase());
    setSaveMessage(null);
    setSaveError(null);
  };

  const handleSaveCourseVocabulary = async () => {
    if (!userId) return;
    const cleanCourse = courseName.trim();
    if (!cleanCourse) {
      setSaveError('Enter a Course or Subject name above before saving vocabulary.');
      return;
    }

    setSaving(true);
    setSaveMessage(null);
    setSaveError(null);
    try {
      const saved = await upsertCourseVocabulary({
        userId,
        courseName: cleanCourse,
        lecturerNames: parseTermsInput(lecturerInput),
        terms: parseTermsInput(termsInput),
      });
      setSavedCourses((prev) => {
        const filtered = prev.filter((item) => item.id !== saved.id);
        return [saved, ...filtered];
      });
      setLastSyncedCourseKey(cleanCourse.toLowerCase());
      setSaveMessage(`Saved vocabulary for "${saved.course_name}".`);
      setTimeout(() => setSaveMessage(null), 3500);
    } catch (err) {
      setSaveError(
        err instanceof Error ? err.message : 'Unable to save course vocabulary.'
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="rounded-xl border border-white/10 bg-[#14141D] p-4">
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        className="flex w-full items-center justify-between gap-3 text-left cursor-pointer"
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <BookMarked className="h-4 w-4 shrink-0 text-[#FF2D55]" aria-hidden="true" />
          <div className="min-w-0">
            <p className="text-xs font-semibold text-white">
              Custom Vocabulary & Nigerian English Keyterms
            </p>
            <p className="mt-0.5 truncate text-[11px] text-[#A1A1AA]">
              {mergedKeyterms.length > 0
                ? `${mergedKeyterms.length} keyterm${mergedKeyterms.length === 1 ? '' : 's'} active for Deepgram Nova-3 & Gemini`
                : 'Add lecturer names, course codes, technical terms, and local expressions'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0 text-xs text-[#A1A1AA]">
          <span className="hidden sm:inline font-mono text-[11px] tabular-nums">
            {mergedKeyterms.length}/100
          </span>
          {expanded ? (
            <ChevronUp className="h-4 w-4" aria-hidden="true" />
          ) : (
            <ChevronDown className="h-4 w-4" aria-hidden="true" />
          )}
        </div>
      </button>

      {expanded && (
        <div className="mt-4 space-y-4 border-t border-white/8 pt-4">
          {savedCourses.length > 0 && (
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <label
                htmlFor="saved-course-vocab-select"
                className="text-[11px] font-medium text-[#A1A1AA]"
              >
                Load saved course vocabulary:
              </label>
              <select
                id="saved-course-vocab-select"
                defaultValue=""
                disabled={disabled}
                onChange={(e) => {
                  if (e.target.value) handleSelectSavedCourse(e.target.value);
                }}
                className="rounded-lg border border-white/10 bg-[#191923] px-3 py-1.5 text-xs text-white focus:border-[#FF2D55] focus:outline-none disabled:opacity-60"
              >
                <option value="">Choose a saved course...</option>
                {savedCourses.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.course_name} ({c.lecturer_names.length + c.terms.length} terms)
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="vocab-lecturer-names"
                className="block text-[11px] font-medium text-white"
              >
                Lecturer & Speaker Names
              </label>
              <input
                id="vocab-lecturer-names"
                type="text"
                value={lecturerInput}
                onChange={(e) => setLecturerInput(e.target.value)}
                disabled={disabled}
                placeholder="e.g., Dr. Adebayo, Prof. Okafor, Engr. Musa"
                className="mt-1.5 w-full rounded-lg border border-white/10 bg-[#191923] px-3 py-2 text-xs text-white placeholder-[#A1A1AA]/50 focus:border-[#FF2D55] focus:outline-none disabled:opacity-60"
              />
              <p className="mt-1 text-[10px] text-[#A1A1AA]">
                Separate multiple names with commas.
              </p>
            </div>

            <div>
              <label
                htmlFor="vocab-technical-terms"
                className="block text-[11px] font-medium text-white"
              >
                Technical Terms & Common Expressions
              </label>
              <textarea
                id="vocab-technical-terms"
                rows={2}
                value={termsInput}
                onChange={(e) => setTermsInput(e.target.value)}
                disabled={disabled}
                placeholder="e.g., carry-over, handout, electrophoresis, GST 101, Naira, JAMB"
                className="mt-1.5 w-full resize-y rounded-lg border border-white/10 bg-[#191923] px-3 py-2 text-xs text-white placeholder-[#A1A1AA]/50 focus:border-[#FF2D55] focus:outline-none disabled:opacity-60"
              />
              <p className="mt-1 text-[10px] text-[#A1A1AA]">
                Separate terms or phrases with commas or new lines (max 100 total).
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-[11px] text-[#A1A1AA]">
              Passed to Deepgram Nova-3 via <code className="font-mono text-white">keyterm</code>{' '}
              and preserved by Gemini proofreading.
            </span>

            {userId && (
              <button
                type="button"
                disabled={disabled || saving || !courseName.trim()}
                onClick={() => void handleSaveCourseVocabulary()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/12 bg-[#191923] px-3 py-1.5 text-xs font-medium text-white hover:border-white/25 transition-colors cursor-pointer disabled:opacity-50"
              >
                {saving ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <Save className="h-3.5 w-3.5 text-[#FF2D55]" aria-hidden="true" />
                )}
                <span>{saving ? 'Saving...' : 'Save for Course'}</span>
              </button>
            )}
          </div>

          {saveMessage && (
            <div
              role="status"
              className="flex items-center gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-300"
            >
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{saveMessage}</span>
            </div>
          )}

          {saveError && (
            <div
              role="alert"
              className="flex items-center gap-2 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-200"
            >
              <AlertCircle className="h-3.5 w-3.5 shrink-0 text-red-400" aria-hidden="true" />
              <span>{saveError}</span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
