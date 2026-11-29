import {
  AlertCircle,
  AlertTriangle,
  BookOpen,
  Check,
  CheckCircle2,
  Copy,
  Download,
  FileText,
  Loader2,
  Pause,
  Play,
  Save,
  Search,
  Sparkles,
  Volume2,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  exportTranscriptAsDocx,
  exportTranscriptAsPdf,
  exportTranscriptAsTxt,
} from '../lib/exporters';
import {
  correctTranscriptWithGemini,
  fetchCourseVocabularies,
  fetchTranscriptSegments,
  fetchUserWorkspaceData,
  getRecordingAudioSignedUrl,
  updateTranscriptContent,
} from '../services/whisperxApi';
import type {
  AppRoute,
  CourseVocabulary,
  Recording,
  Transcript,
  TranscriptSegment,
  TranscriptViewMode,
  UncertainCorrectionSpan,
} from '../types/whisperx';

interface TranscriptEditorPageProps {
  selectedTranscriptId: string | null;
  onSelectTranscript: (id: string) => void;
  onNavigate: (route: AppRoute) => void;
  onOpenStudyAssistant: (transcriptId: string) => void;
}

const LOW_CONFIDENCE_THRESHOLD = 0.78;
const TIMESTAMP_TOKEN_REGEX = /(\[(?:\d{1,2}:)?\d{1,2}:\d{2}(?:\.\d{1,2})?\])/g;

function formatTimestamp(totalSeconds: number, includeTenths = false): string {
  const safe = Math.max(0, totalSeconds);
  const whole = Math.floor(safe);
  const hrs = Math.floor(whole / 3600);
  const mins = Math.floor((whole % 3600) / 60);
  const secs = whole % 60;
  const base =
    hrs > 0
      ? [hrs, mins, secs].map((v) => String(v).padStart(2, '0')).join(':')
      : [mins, secs].map((v) => String(v).padStart(2, '0')).join(':');

  if (includeTenths) {
    const tenths = Math.floor((safe - whole) * 10);
    return `${base}.${tenths}`;
  }
  return base;
}

function parseTimestampToken(token: string): number | null {
  const inner = token.replace(/^\[|\]$/g, '').trim();
  const parts = inner.split(':').map((p) => Number(p));
  if (parts.some((n) => Number.isNaN(n))) return null;
  if (parts.length === 2) {
    return parts[0] * 60 + parts[1];
  }
  if (parts.length === 3) {
    return parts[0] * 3600 + parts[1] * 60 + parts[2];
  }
  return null;
}

export function TranscriptEditorPage({
  selectedTranscriptId,
  onSelectTranscript,
  onNavigate,
  onOpenStudyAssistant,
}: TranscriptEditorPageProps) {
  const [transcripts, setTranscripts] = useState<Transcript[]>([]);
  const [recordings, setRecordings] = useState<Recording[]>([]);
  const [vocabularies, setVocabularies] = useState<CourseVocabulary[]>([]);
  const [segments, setSegments] = useState<TranscriptSegment[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingSegments, setLoadingSegments] = useState(false);

  const [titleDraft, setTitleDraft] = useState('');
  const [rawDraft, setRawDraft] = useState('');
  const [correctedDraft, setCorrectedDraft] = useState('');

  const [viewMode, setViewMode] = useState<TranscriptViewMode>('comparison');
  const [originalDisplayMode, setOriginalDisplayMode] = useState<'interactive' | 'text'>(
    'interactive'
  );
  const [searchTerm, setSearchTerm] = useState('');
  const [segmentFilter, setSegmentFilter] = useState<'all' | 'low-confidence'>('all');

  const [saving, setSaving] = useState(false);
  const [correcting, setCorrecting] = useState(false);
  const correctingRef = useRef(false);
  const [copied, setCopied] = useState(false);
  const [uncertainSpans, setUncertainSpans] = useState<UncertainCorrectionSpan[]>([]);

  // Audio playback state for click-to-seek verification
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const pendingSeekSecondsRef = useRef<number | null>(null);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [audioLoading, setAudioLoading] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentAudioTime, setCurrentAudioTime] = useState(0);
  const [audioDuration, setAudioDuration] = useState(0);

  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const loadWorkspace = useCallback(async () => {
    setLoading(true);
    setErrorMessage(null);
    try {
      const [data, vocabList] = await Promise.all([
        fetchUserWorkspaceData(),
        fetchCourseVocabularies(),
      ]);
      setTranscripts(data.transcripts);
      setRecordings(data.recordings);
      setVocabularies(vocabList);

      const target =
        data.transcripts.find((t) => t.id === selectedTranscriptId) ?? data.transcripts[0] ?? null;

      if (target) {
        if (target.id !== selectedTranscriptId) {
          onSelectTranscript(target.id);
        }
        setTitleDraft(target.title);
        setRawDraft(target.raw_text);
        setCorrectedDraft(target.corrected_text ?? '');
        setUncertainSpans(Array.isArray(target.uncertain_spans) ? target.uncertain_spans : []);
      }
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to load transcripts.');
    } finally {
      setLoading(false);
    }
  }, [selectedTranscriptId, onSelectTranscript]);

  useEffect(() => {
    void loadWorkspace();
  }, [loadWorkspace]);

  const activeTranscript =
    transcripts.find((t) => t.id === selectedTranscriptId) ?? transcripts[0] ?? null;

  const activeRecording = useMemo(
    () =>
      activeTranscript
        ? recordings.find((r) => r.id === activeTranscript.recording_id) ?? null
        : null,
    [activeTranscript, recordings]
  );

  // Load timestamped segments and signed audio URL for active transcript
  useEffect(() => {
    if (!activeTranscript) {
      setSegments([]);
      setAudioUrl(null);
      return;
    }

    let cancelled = false;
    pendingSeekSecondsRef.current = null;
    setLoadingSegments(true);
    setIsPlaying(false);
    setCurrentAudioTime(0);
    setAudioDuration(0);

    fetchTranscriptSegments(activeTranscript.id)
      .then((list) => {
        if (!cancelled) setSegments(list);
      })
      .catch(() => {
        if (!cancelled) setSegments([]);
      })
      .finally(() => {
        if (!cancelled) setLoadingSegments(false);
      });

    if (activeRecording?.storage_path) {
      setAudioLoading(true);
      getRecordingAudioSignedUrl(activeRecording.storage_path)
        .then((signed) => {
          if (!cancelled) setAudioUrl(signed);
        })
        .catch(() => {
          if (!cancelled) setAudioUrl(null);
        })
        .finally(() => {
          if (!cancelled) setAudioLoading(false);
        });
    } else {
      setAudioUrl(null);
      setAudioLoading(false);
    }

    return () => {
      cancelled = true;
    };
  }, [activeTranscript, activeRecording]);

  // Smoothly track playback time via requestAnimationFrame while audio is playing
  useEffect(() => {
    if (!isPlaying) return;
    let rafId = 0;

    const tick = () => {
      if (audioRef.current) {
        setCurrentAudioTime(audioRef.current.currentTime);
      }
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying]);

  const handleTranscriptSwitch = (id: string) => {
    onSelectTranscript(id);
    const chosen = transcripts.find((t) => t.id === id);
    if (chosen) {
      setTitleDraft(chosen.title);
      setRawDraft(chosen.raw_text);
      setCorrectedDraft(chosen.corrected_text ?? '');
      setUncertainSpans(Array.isArray(chosen.uncertain_spans) ? chosen.uncertain_spans : []);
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
      setStatusMessage('Transcript changes saved while preserving your original transcript.');
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to save transcript changes.');
    } finally {
      setSaving(false);
    }
  };

  const lowConfidenceWords = useMemo(() => {
    const words = new Set<string>();
    for (const seg of segments) {
      if (!Array.isArray(seg.word_timings)) continue;
      for (const w of seg.word_timings) {
        if (typeof w.confidence === 'number' && w.confidence < LOW_CONFIDENCE_THRESHOLD && w.word) {
          words.add(w.word);
        }
      }
    }
    return Array.from(words);
  }, [segments]);

  const lowConfidenceWordInstancesCount = useMemo(() => {
    let count = 0;
    for (const seg of segments) {
      if (!Array.isArray(seg.word_timings)) continue;
      for (const w of seg.word_timings) {
        if (typeof w.confidence === 'number' && w.confidence < LOW_CONFIDENCE_THRESHOLD) {
          count += 1;
        }
      }
    }
    return count;
  }, [segments]);

  const lowConfidenceSegments = useMemo(
    () =>
      segments.filter(
        (seg) =>
          seg.confidence_flag === 'uncertain' ||
          (Array.isArray(seg.word_timings) &&
            seg.word_timings.some(
              (w) => typeof w.confidence === 'number' && w.confidence < LOW_CONFIDENCE_THRESHOLD
            ))
      ),
    [segments]
  );

  const visibleSegments =
    segmentFilter === 'low-confidence' ? lowConfidenceSegments : segments;

  const hasInlineTimestamps = useMemo(
    () => /\[(?:\d{1,2}:)?\d{1,2}:\d{2}(?:\.\d{1,2})?\]/.test(rawDraft),
    [rawDraft]
  );

  const canUseInteractiveView = segments.length > 0 || hasInlineTimestamps;

  const matchingCourseVocabulary = useMemo(() => {
    const courseKey = activeRecording?.course_name?.trim().toLowerCase();
    if (!courseKey) return [];
    const match = vocabularies.find((v) => v.course_name.trim().toLowerCase() === courseKey);
    if (!match) return [];
    return [match.course_name, ...match.lecturer_names, ...match.terms].filter(Boolean);
  }, [activeRecording, vocabularies]);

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
        courseName: activeRecording?.course_name ?? undefined,
        customVocabulary:
          matchingCourseVocabulary.length > 0 ? matchingCourseVocabulary : undefined,
        lowConfidenceWords: lowConfidenceWords.length > 0 ? lowConfidenceWords : undefined,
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
                uncertain_spans: result.uncertainSpans ?? [],
              }
            : t
        )
      );
      setStatusMessage(
        result.uncertainSpans?.length
          ? `AI proofreading complete. Review ${result.uncertainSpans.length} flagged Nigerian-English / ambiguous edit(s) below.`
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

  const handleSeekAndPlay = useCallback(
    (seconds: number) => {
      const audio = audioRef.current;
      if (!audio || !audioUrl) {
        setErrorMessage('Original audio file is not available for replay on this transcript.');
        return;
      }
      setErrorMessage(null);
      const target = Math.max(0, seconds);
      if (audio.readyState >= 1) {
        audio.currentTime = target;
        setCurrentAudioTime(target);
        void audio.play().catch(() => {
          setErrorMessage('Unable to play audio in this browser.');
        });
      } else {
        pendingSeekSecondsRef.current = target;
        audio.load();
        void audio.play().catch(() => {
          // Seek and playback will complete on loadedmetadata
        });
      }
    },
    [audioUrl]
  );

  const handleTogglePlay = () => {
    const audio = audioRef.current;
    if (!audio || !audioUrl) return;
    if (audio.paused) {
      void audio.play().catch(() => {
        setErrorMessage('Unable to play audio in this browser.');
      });
    } else {
      audio.pause();
    }
  };

  const handleAcceptUncertainSpan = (idx: number) => {
    const span = uncertainSpans[idx];
    if (!span) return;
    const baseText = correctedDraft || rawDraft;
    if (span.original && baseText.includes(span.original)) {
      setCorrectedDraft(baseText.replace(span.original, span.suggested));
    }
    setUncertainSpans((prev) => prev.filter((_, i) => i !== idx));
    setStatusMessage(`Applied "${span.suggested}". Click Save to persist your manual edit.`);
  };

  const handleDismissUncertainSpan = (idx: number) => {
    setUncertainSpans((prev) => prev.filter((_, i) => i !== idx));
  };

  const activeTextForExport = (
    viewMode === 'original' ? rawDraft : correctedDraft || rawDraft
  ).trim();

  const activeWordCount = activeTextForExport ? activeTextForExport.split(/\s+/).length : 0;
  const estimatedReadMinutes =
    activeWordCount > 0 ? Math.max(1, Math.ceil(activeWordCount / 200)) : 0;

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

  const renderInlineTimestampText = (text: string) => {
    const parts = text.split(TIMESTAMP_TOKEN_REGEX);
    return parts.map((part, idx) => {
      const parsedSeconds = parseTimestampToken(part);
      if (parsedSeconds !== null) {
        return (
          <button
            key={idx}
            type="button"
            onClick={() => handleSeekAndPlay(parsedSeconds)}
            disabled={!audioUrl}
            title={
              audioUrl
                ? `Seek audio player to ${formatTimestamp(parsedSeconds)}`
                : 'Original audio unavailable'
            }
            className="mx-0.5 inline-flex items-center gap-1 rounded border border-white/10 bg-[#191923] px-1.5 py-0.5 font-mono text-[11px] tabular-nums text-[#FF2D55] hover:border-[#FF2D55]/60 cursor-pointer disabled:opacity-50"
          >
            <Play className="h-2.5 w-2.5" aria-hidden="true" />
            <span>{part}</span>
          </button>
        );
      }
      return <span key={idx}>{part}</span>;
    });
  };

  const renderInteractiveSegmentList = (list: TranscriptSegment[], emptyLabel: string) => {
    if (loadingSegments) {
      return (
        <div className="flex items-center justify-center py-12 text-xs text-[#A1A1AA]">
          <Loader2 className="mr-2 h-4 w-4 animate-spin text-[#FF2D55]" aria-hidden="true" />
          <span>Loading timestamped transcript...</span>
        </div>
      );
    }

    if (list.length === 0) {
      if (hasInlineTimestamps) {
        return (
          <div className="mt-4 max-h-[26rem] overflow-y-auto rounded-lg border border-white/8 bg-[#14141D] p-4 text-sm leading-relaxed text-white/90 whitespace-pre-wrap">
            {renderInlineTimestampText(rawDraft)}
          </div>
        );
      }
      return <p className="py-8 text-center text-xs text-[#A1A1AA]">{emptyLabel}</p>;
    }

    return (
      <div className="mt-4 max-h-[26rem] space-y-2.5 overflow-y-auto pr-1">
        {list.map((seg) => {
          const isActiveSegment =
            (isPlaying || currentAudioTime > 0) &&
            currentAudioTime >= seg.start_seconds &&
            currentAudioTime <= Math.max(seg.end_seconds, seg.start_seconds + 0.5);
          const hasTimings = Array.isArray(seg.word_timings) && seg.word_timings.length > 0;
          const matchesSearch =
            searchTerm.trim() &&
            seg.original_text.toLowerCase().includes(searchTerm.trim().toLowerCase());

          return (
            <div
              key={seg.id}
              className={`rounded-lg border p-3.5 text-xs transition-colors ${
                isActiveSegment
                  ? 'border-[#FF2D55]/70 bg-[#14141D]'
                  : matchesSearch
                  ? 'border-[#FF2D55]/35 bg-[#14141D]'
                  : 'border-white/8 bg-[#14141D]'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleSeekAndPlay(seg.start_seconds)}
                    disabled={!audioUrl}
                    title={
                      audioUrl
                        ? `Seek audio player to ${formatTimestamp(seg.start_seconds, true)}`
                        : 'Original audio unavailable'
                    }
                    className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 font-mono text-[11px] tabular-nums transition-colors cursor-pointer disabled:opacity-50 ${
                      isActiveSegment
                        ? 'border-[#FF2D55] bg-[#FF2D55] text-white'
                        : 'border-white/10 bg-[#191923] text-[#FF2D55] hover:border-[#FF2D55]/55'
                    }`}
                  >
                    <Play className="h-3 w-3" aria-hidden="true" />
                    <span>[{formatTimestamp(seg.start_seconds)}]</span>
                  </button>

                  {seg.speaker_label && (
                    <span className="rounded-md border border-white/10 bg-[#191923] px-2 py-0.5 text-[11px] font-medium text-white">
                      {seg.speaker_label}
                    </span>
                  )}

                  {seg.confidence_flag === 'uncertain' && (
                    <span className="inline-flex items-center gap-1 rounded-md border border-amber-500/35 bg-amber-500/10 px-2 py-0.5 text-[11px] font-medium text-amber-200">
                      <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                      <span>Check wording</span>
                    </span>
                  )}
                </div>

                {audioUrl && (
                  <span className="font-mono text-[10px] tabular-nums text-[#A1A1AA]">
                    {formatTimestamp(seg.start_seconds)} – {formatTimestamp(seg.end_seconds)}
                  </span>
                )}
              </div>

              {hasTimings ? (
                <p className="leading-relaxed text-sm text-white/90">
                  {seg.word_timings!.map((w, wordIdx) => {
                    const isActiveWord =
                      (isPlaying || currentAudioTime > 0) &&
                      currentAudioTime >= w.start &&
                      currentAudioTime <= Math.max(w.end, w.start + 0.15);
                    const isLowConf =
                      typeof w.confidence === 'number' && w.confidence < LOW_CONFIDENCE_THRESHOLD;
                    const isWordSearchMatch =
                      searchTerm.trim() &&
                      w.word.toLowerCase().includes(searchTerm.trim().toLowerCase());

                    return (
                      <span key={`${seg.id}-${wordIdx}`}>
                        <button
                          type="button"
                          onClick={() => handleSeekAndPlay(w.start)}
                          disabled={!audioUrl}
                          title={
                            typeof w.confidence === 'number'
                              ? `${formatTimestamp(w.start, true)} · ${Math.round(
                                  w.confidence * 100
                                )}% confidence · Click to seek audio`
                              : `${formatTimestamp(w.start, true)} · Click to seek audio`
                          }
                          className={`inline rounded px-0.5 text-left transition-colors ${
                            audioUrl ? 'cursor-pointer hover:bg-white/10' : ''
                          } ${
                            isActiveWord
                              ? 'bg-[#FF2D55] text-white font-medium'
                              : isLowConf
                              ? 'bg-amber-500/20 text-amber-200 underline decoration-amber-400/80 decoration-dotted underline-offset-4'
                              : isWordSearchMatch
                              ? 'bg-[#FF2D55]/25 text-white'
                              : ''
                          }`}
                        >
                          {w.word}
                        </button>{' '}
                      </span>
                    );
                  })}
                </p>
              ) : (
                <p className="leading-relaxed text-sm text-white/90">
                  {renderInlineTimestampText(seg.original_text)}
                </p>
              )}
            </div>
          );
        })}
      </div>
    );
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
          <p className="text-xs font-medium text-[#FF2D55]">
            Verification & Editing
            {activeRecording?.course_name ? ` · ${activeRecording.course_name}` : ''}
          </p>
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

      {/* Sticky Audio Replay Bar for Instant Verification */}
      {(audioUrl || audioLoading) && (
        <div className="sticky top-16 z-20 flex flex-wrap items-center gap-3 rounded-xl border border-white/10 bg-[#191923] px-4 py-3 text-xs shadow-lg">
          {audioUrl && (
            <audio
              ref={audioRef}
              src={audioUrl}
              preload="metadata"
              onPlay={() => setIsPlaying(true)}
              onPause={() => setIsPlaying(false)}
              onEnded={() => setIsPlaying(false)}
              onTimeUpdate={(e) => setCurrentAudioTime(e.currentTarget.currentTime)}
              onLoadedMetadata={(e) => {
                if (Number.isFinite(e.currentTarget.duration)) {
                  setAudioDuration(e.currentTarget.duration);
                }
                if (pendingSeekSecondsRef.current !== null) {
                  const target = pendingSeekSecondsRef.current;
                  pendingSeekSecondsRef.current = null;
                  e.currentTarget.currentTime = target;
                  setCurrentAudioTime(target);
                  void e.currentTarget.play().catch(() => {});
                }
              }}
              className="hidden"
            />
          )}

          <button
            type="button"
            disabled={!audioUrl}
            onClick={handleTogglePlay}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#FF2D55] px-3 py-1.5 font-semibold text-white hover:bg-[#E02448] transition-colors cursor-pointer disabled:opacity-50"
          >
            {audioLoading ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : isPlaying ? (
              <Pause className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <Play className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>{audioLoading ? 'Loading Audio...' : isPlaying ? 'Pause' : 'Play Audio'}</span>
          </button>

          <div className="flex flex-1 items-center gap-3 min-w-[200px]">
            <Volume2 className="h-4 w-4 shrink-0 text-[#A1A1AA]" aria-hidden="true" />
            <input
              type="range"
              min={0}
              max={audioDuration || activeRecording?.duration_seconds || 100}
              step={0.1}
              value={currentAudioTime}
              disabled={!audioUrl}
              onChange={(e) => {
                const next = Number(e.target.value);
                setCurrentAudioTime(next);
                if (audioRef.current) audioRef.current.currentTime = next;
              }}
              aria-label="Lecture audio playback position"
              className="w-full accent-[#FF2D55] cursor-pointer"
            />
            <span className="font-mono text-[11px] tabular-nums text-[#A1A1AA] whitespace-nowrap">
              {formatTimestamp(currentAudioTime)} /{' '}
              {formatTimestamp(audioDuration || activeRecording?.duration_seconds || 0)}
            </span>
          </div>
        </div>
      )}

      {/* Editor Toolbar */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div className="flex items-center gap-1 rounded-lg border border-white/8 bg-[#14141D] p-1">
          {(
            [
              { id: 'original', label: 'Original Transcript' },
              { id: 'corrected', label: 'AI-Corrected / Manual Edit' },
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

      {/* Editor Panes: Original supports interactive click-to-seek timestamps & words; Corrected pane is editable */}
      <div
        className={`grid gap-6 ${viewMode === 'comparison' ? 'lg:grid-cols-2' : 'grid-cols-1'}`}
      >
        {(viewMode === 'original' || viewMode === 'comparison') && (
          <div className="rounded-xl border border-white/8 bg-[#191923] p-5">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/8 pb-3">
              <div>
                <h2 className="font-display text-sm font-semibold text-white">
                  Original Transcript
                </h2>
                <p className="text-[11px] text-[#A1A1AA]">
                  {canUseInteractiveView && originalDisplayMode === 'interactive'
                    ? 'Click any [MM:SS] timestamp or word to seek the audio player for verification'
                    : 'Preserved Deepgram Nova-3 output with speaker labels & timestamps'}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {canUseInteractiveView && (
                  <div className="inline-flex items-center rounded-md border border-white/10 bg-[#14141D] p-0.5">
                    <button
                      type="button"
                      onClick={() => setOriginalDisplayMode('interactive')}
                      className={`rounded px-2 py-1 text-[11px] font-medium cursor-pointer ${
                        originalDisplayMode === 'interactive'
                          ? 'bg-[#191923] text-white'
                          : 'text-[#A1A1AA] hover:text-white'
                      }`}
                    >
                      Interactive
                    </button>
                    <button
                      type="button"
                      onClick={() => setOriginalDisplayMode('text')}
                      className={`rounded px-2 py-1 text-[11px] font-medium cursor-pointer ${
                        originalDisplayMode === 'text'
                          ? 'bg-[#191923] text-white'
                          : 'text-[#A1A1AA] hover:text-white'
                      }`}
                    >
                      Plain Text
                    </button>
                  </div>
                )}
                <span className="font-mono text-xs tabular-nums text-[#A1A1AA]">
                  {rawDraft.trim() ? rawDraft.trim().split(/\s+/).length : 0} words
                </span>
              </div>
            </div>

            {canUseInteractiveView && originalDisplayMode === 'interactive' ? (
              renderInteractiveSegmentList(
                segments,
                'No timestamped segments saved for this transcript.'
              )
            ) : (
              <textarea
                value={rawDraft}
                readOnly
                rows={18}
                aria-label="Original preserved transcript text"
                className="mt-4 w-full resize-y rounded-lg border border-white/8 bg-[#14141D] p-4 text-sm leading-relaxed text-white/90 focus:border-[#FF2D55] focus:outline-none"
              />
            )}
          </div>
        )}

        {(viewMode === 'corrected' || viewMode === 'comparison') && (
          <div className="rounded-xl border border-white/8 bg-[#191923] p-5">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/8 pb-3">
              <div>
                <h2 className="font-display text-sm font-semibold text-white">
                  AI-Corrected & Manual Edit
                </h2>
                <p className="text-[11px] text-[#A1A1AA]">
                  Edit freely without altering your preserved original transcript
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {!correctedDraft.trim() && rawDraft.trim() && (
                  <button
                    type="button"
                    onClick={() => setCorrectedDraft(rawDraft)}
                    className="rounded-md border border-white/10 bg-[#14141D] px-2.5 py-1 text-[11px] font-medium text-white hover:border-white/25 cursor-pointer"
                  >
                    Copy Original Here
                  </button>
                )}
                <span className="font-mono text-xs tabular-nums text-[#A1A1AA]">
                  {correctedDraft.trim() ? correctedDraft.trim().split(/\s+/).length : 0} words
                </span>
              </div>
            </div>
            <textarea
              value={correctedDraft}
              onChange={(e) => setCorrectedDraft(e.target.value)}
              rows={18}
              placeholder="Click AI Correction to proofread with Nigerian-English awareness, or click Copy Original Here to edit manually..."
              aria-label="AI-corrected and manually editable transcript text"
              className="mt-4 w-full resize-y rounded-lg border border-white/8 bg-[#14141D] p-4 text-sm leading-relaxed text-white placeholder-[#A1A1AA]/50 focus:border-[#FF2D55] focus:outline-none"
            />
          </div>
        )}
      </div>

      {/* Dedicated Low-Confidence Filter & Timestamp Review Card (always accessible even in AI-Corrected single-pane mode) */}
      {(segments.length > 0 || loadingSegments) && (
        <div className="rounded-xl border border-white/8 bg-[#191923] p-5 space-y-4">
          <div className="flex flex-col justify-between gap-3 border-b border-white/8 pb-4 sm:flex-row sm:items-center">
            <div>
              <h3 className="font-display text-sm font-semibold text-white">
                Timestamp Replay & Low-Confidence Review
              </h3>
              <p className="mt-0.5 text-xs text-[#A1A1AA]">
                Filter low-confidence segments or click any timestamp/word to seek the audio player.
                {lowConfidenceWordInstancesCount > 0 &&
                  ` ${lowConfidenceWordInstancesCount} low-confidence word${
                    lowConfidenceWordInstancesCount === 1 ? '' : 's'
                  } flagged (< 78% confidence).`}
              </p>
            </div>

            <div className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-[#14141D] p-1 self-start sm:self-auto">
              <button
                type="button"
                onClick={() => setSegmentFilter('all')}
                className={`rounded-md px-2.5 py-1 text-[11px] font-medium cursor-pointer ${
                  segmentFilter === 'all'
                    ? 'bg-[#191923] text-white border border-white/10'
                    : 'text-[#A1A1AA] hover:text-white'
                }`}
              >
                All Segments ({segments.length})
              </button>
              <button
                type="button"
                onClick={() => setSegmentFilter('low-confidence')}
                className={`rounded-md px-2.5 py-1 text-[11px] font-medium cursor-pointer ${
                  segmentFilter === 'low-confidence'
                    ? 'bg-[#191923] text-white border border-white/10'
                    : 'text-[#A1A1AA] hover:text-white'
                }`}
              >
                Low Confidence ({lowConfidenceSegments.length})
              </button>
            </div>
          </div>

          {renderInteractiveSegmentList(
            visibleSegments,
            'No low-confidence segments detected in this transcript.'
          )}
        </div>
      )}

      {/* Uncertain Corrections Review Panel */}
      {uncertainSpans.length > 0 && (
        <div className="rounded-xl border border-amber-500/30 bg-[#191923] p-5">
          <h3 className="font-display text-sm font-semibold text-white">
            Flagged Uncertain Corrections ({uncertainSpans.length})
          </h3>
          <p className="mt-1 text-xs text-[#A1A1AA]">
            Gemini flagged these phrases for manual verification instead of guessing, preserving
            Nigerian expressions and lecturer meaning.
          </p>
          <div className="mt-4 grid gap-3 md:grid-cols-2">
            {uncertainSpans.map((span, idx) => (
              <div
                key={idx}
                className="rounded-lg border border-white/8 bg-[#14141D] p-3.5 text-xs space-y-2"
              >
                <p className="text-[#A1A1AA]">
                  Original: <span className="text-white">{span.original}</span>
                </p>
                <p className="text-[#A1A1AA]">
                  Suggested: <span className="text-[#FF2D55] font-medium">{span.suggested}</span>
                </p>
                <p className="text-[#A1A1AA]/90">{span.reason}</p>
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => handleAcceptUncertainSpan(idx)}
                    className="rounded-md bg-[#FF2D55] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#E02448] cursor-pointer"
                  >
                    Accept Suggestion
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDismissUncertainSpan(idx)}
                    className="rounded-md border border-white/10 bg-[#191923] px-2.5 py-1 text-[11px] text-[#A1A1AA] hover:text-white cursor-pointer"
                  >
                    Keep Current
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
