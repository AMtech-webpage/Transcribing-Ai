import { AlertCircle, CheckCircle2, FileAudio, Loader2, Upload } from 'lucide-react';
import { useRef, useState, type ChangeEvent } from 'react';
import { CustomVocabularyPanel } from '../components/vocabulary/CustomVocabularyPanel';
import { AI_CONFIG } from '../config/whisperx';
import { useAuth } from '../context/AuthContext';
import { saveRecordingAndTranscribe, type TranscriptionProgress } from '../services/whisperxApi';
import type { AppRoute, WhisperXSettings } from '../types/whisperx';

interface AudioUploadPageProps {
  settings: WhisperXSettings;
  onNavigate: (route: AppRoute) => void;
  onOpenTranscript: (transcriptId: string, route?: AppRoute) => void;
}

export function AudioUploadPage({
  settings,
  onNavigate,
  onOpenTranscript,
}: AudioUploadPageProps) {
  const { user } = useAuth();

  const [file, setFile] = useState<File | null>(null);
  const [title, setTitle] = useState('');
  const [courseName, setCourseName] = useState('');
  const [customKeyterms, setCustomKeyterms] = useState<string[]>([]);
  const [isSupportedExtension, setIsSupportedExtension] = useState(true);

  const [transcribing, setTranscribing] = useState(false);
  const [progress, setProgress] = useState<TranscriptionProgress | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const transcribingRef = useRef(false);

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    setErrorMessage(null);
    const chosen = e.target.files?.[0];
    if (!chosen) return;

    if (chosen.size === 0) {
      setFile(null);
      setErrorMessage('The selected audio file is empty (0 bytes). Choose a valid recording.');
      return;
    }

    const maxUploadBytes = 250 * 1024 * 1024;
    if (chosen.size > maxUploadBytes) {
      setFile(null);
      setErrorMessage('Audio file exceeds the 250 MB upload limit. Split or compress it first.');
      return;
    }

    const ext = chosen.name.split('.').pop()?.toLowerCase() ?? '';
    const supported = (AI_CONFIG.supportedAudioFormats as readonly string[]).includes(ext);

    setFile(chosen);
    setIsSupportedExtension(supported);
    if (!title.trim()) {
      setTitle(chosen.name.replace(/\.[^.]+$/, ''));
    }
  };

  const formatBytes = (bytes: number) => `${(bytes / (1024 * 1024)).toFixed(2)} MB`;

  const handleTranscribe = async () => {
    if (!file || !user || transcribingRef.current) return;
    transcribingRef.current = true;
    setErrorMessage(null);
    setTranscribing(true);
    setProgress({
      completedSegments: 0,
      totalSegments: 2,
      currentStepLabel: 'Preparing upload for Deepgram Nova-3...',
    });

    try {
      const { transcript } = await saveRecordingAndTranscribe({
        userId: user.id,
        title: title.trim() || file.name,
        courseName,
        keyterms: customKeyterms,
        audioBlob: file,
        durationSeconds: 0,
        sourceType: 'upload',
        language: settings.defaultLanguage,
        fileName: file.name,
        autoCorrect: settings.autoCorrectAfterTranscription,
        onProgress: setProgress,
      });

      onOpenTranscript(transcript.id, 'editor');
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Failed to transcribe uploaded audio file.'
      );
    } finally {
      transcribingRef.current = false;
      setTranscribing(false);
    }
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col justify-between gap-4 border-b border-white/8 pb-6 sm:flex-row sm:items-end">
        <div>
          <p className="text-xs font-medium text-[#FF2D55]">Audio Upload</p>
          <h1 className="mt-1.5 font-display text-2xl font-bold tracking-tight text-white">
            Upload Lecture Audio
          </h1>
          <p className="mt-1.5 text-sm text-[#A1A1AA]">
            Import an existing audio recording from your device to transcribe and turn into study
            notes.
          </p>
        </div>

        <button
          type="button"
          disabled={transcribing}
          onClick={() => onNavigate('record')}
          className="rounded-lg border border-white/12 bg-[#14141D] px-4 py-2 text-xs font-medium text-white hover:border-white/25 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
        >
          Go to Recording Studio
        </button>
      </div>

      <div className="rounded-xl border border-white/10 bg-[#191923] p-6 sm:p-8 space-y-6">
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="upload-title" className="block text-xs font-medium text-white">
              Lecture Title
            </label>
            <input
              id="upload-title"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              disabled={transcribing}
              placeholder="e.g., Microeconomics Week 3"
              className="mt-1.5 w-full rounded-lg border border-white/10 bg-[#14141D] px-3.5 py-2.5 text-sm text-white placeholder-[#A1A1AA]/50 focus:border-[#FF2D55] focus:outline-none disabled:opacity-60"
            />
          </div>
          <div>
            <label htmlFor="upload-course" className="block text-xs font-medium text-white">
              Course or Subject
            </label>
            <input
              id="upload-course"
              type="text"
              value={courseName}
              onChange={(e) => setCourseName(e.target.value)}
              disabled={transcribing}
              placeholder="e.g., ECON 101"
              className="mt-1.5 w-full rounded-lg border border-white/10 bg-[#14141D] px-3.5 py-2.5 text-sm text-white placeholder-[#A1A1AA]/50 focus:border-[#FF2D55] focus:outline-none disabled:opacity-60"
            />
          </div>
        </div>

        <CustomVocabularyPanel
          userId={user?.id}
          courseName={courseName}
          onCourseNameChange={setCourseName}
          onKeytermsChange={setCustomKeyterms}
          disabled={transcribing}
        />

        <label
          htmlFor="audio-file-input"
          className="flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed border-white/15 bg-[#14141D] px-6 py-12 text-center transition-colors hover:border-[#FF2D55]/60"
        >
          <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-white/10 bg-[#191923]">
            <Upload className="h-5 w-5 text-[#FF2D55]" aria-hidden="true" />
          </div>
          <p className="mt-4 font-display text-base font-semibold text-white">
            Choose an audio file from your computer
          </p>
          <p className="mt-1.5 text-xs text-[#A1A1AA]">
            Supported formats: {AI_CONFIG.supportedAudioFormats.join(', ').toUpperCase()}
          </p>
          <input
            id="audio-file-input"
            type="file"
            accept="audio/*,video/mp4,video/webm"
            disabled={transcribing}
            onChange={handleFileChange}
            className="sr-only"
          />
        </label>

        {file && (
          <div className="rounded-xl border border-white/8 bg-[#14141D] p-5">
            <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
              <div className="flex items-start gap-3 min-w-0">
                <FileAudio className="mt-0.5 h-5 w-5 shrink-0 text-[#FF2D55]" aria-hidden="true" />
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-white">{file.name}</p>
                  <p className="mt-1 font-mono text-xs tabular-nums text-[#A1A1AA]">
                    {formatBytes(file.size)} · {file.type || 'audio'}
                  </p>
                </div>
              </div>

              <button
                type="button"
                disabled={transcribing}
                onClick={() => void handleTranscribe()}
                className="inline-flex items-center gap-2 rounded-lg bg-[#FF2D55] px-4 py-2 text-xs font-semibold text-white hover:bg-[#E02448] transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
              >
                {transcribing && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
                <span>{transcribing ? 'Transcribing...' : 'Transcribe Audio'}</span>
              </button>
            </div>

            <div className="mt-4 border-t border-white/8 pt-4 text-xs">
              <div className="flex items-center gap-2">
                {isSupportedExtension ? (
                  <>
                    <CheckCircle2 className="h-4 w-4 text-emerald-400" aria-hidden="true" />
                    <span className="text-white/90">Supported audio format ready</span>
                  </>
                ) : (
                  <>
                    <AlertCircle className="h-4 w-4 text-amber-400" aria-hidden="true" />
                    <span className="text-amber-200">
                      Uncommon format — automatic WAV segmentation will be attempted if needed
                    </span>
                  </>
                )}
              </div>
            </div>
          </div>
        )}

        {transcribing && progress && (
          <div className="rounded-lg border border-white/10 bg-[#14141D] p-4 text-xs">
            <div className="flex items-center justify-between text-white">
              <span>{progress.currentStepLabel}</span>
              <span className="font-mono tabular-nums text-[#A1A1AA]">
                {progress.completedSegments}/{progress.totalSegments}
              </span>
            </div>
            <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[#09090F]">
              <div
                style={{
                  width: `${Math.max(
                    10,
                    Math.round((progress.completedSegments / Math.max(1, progress.totalSegments)) * 100)
                  )}%`,
                }}
                className="h-full bg-[#FF2D55] transition-[width] duration-200"
              />
            </div>
          </div>
        )}

        {errorMessage && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-lg border border-red-500/30 bg-red-500/10 p-3.5 text-xs leading-relaxed text-red-200"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" aria-hidden="true" />
            <span>{errorMessage}</span>
          </div>
        )}
      </div>
    </div>
  );
}
