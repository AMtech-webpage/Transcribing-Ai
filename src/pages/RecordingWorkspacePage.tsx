import {
  AlertCircle,
  Loader2,
  Mic,
  Pause,
  Play,
  RotateCcw,
  Save,
  Sparkles,
  Square,
  Trash2,
  Volume2,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import {
  appendRecordingChunk,
  assembleSessionAudioBlob,
  deleteStoredRecordingSession,
  getAllStoredSessions,
  saveRecordingSessionMeta,
  type StoredRecordingSession,
} from '../lib/indexedDbAudio';
import { saveRecordingAndTranscribe, type TranscriptionProgress } from '../services/whisperxApi';
import type { AppRoute, RecordingStatus, WhisperXSettings } from '../types/whisperx';

interface RecordingWorkspacePageProps {
  settings: WhisperXSettings;
  onNavigate: (route: AppRoute) => void;
  onOpenTranscript: (transcriptId: string, route?: AppRoute) => void;
}

interface AudioDeviceItem {
  deviceId: string;
  label: string;
}

function formatClock(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  return [hrs, mins, secs].map((v) => String(v).padStart(2, '0')).join(':');
}

function selectSupportedMimeType(): string {
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/ogg;codecs=opus',
    'audio/mp4',
  ];
  for (const type of candidates) {
    if (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(type)) {
      return type;
    }
  }
  return 'audio/webm';
}

export function RecordingWorkspacePage({
  settings,
  onNavigate,
  onOpenTranscript,
}: RecordingWorkspacePageProps) {
  const { user } = useAuth();

  const [lectureTitle, setLectureTitle] = useState('');
  const [courseName, setCourseName] = useState('');
  const [status, setStatus] = useState<RecordingStatus>('idle');
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [devices, setDevices] = useState<AudioDeviceItem[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState<string>('default');

  const [waveformBars, setWaveformBars] = useState<number[]>(() => Array(44).fill(12));
  const [inputLevel, setInputLevel] = useState(0);

  const [recordedBlob, setRecordedBlob] = useState<Blob | null>(null);
  const [recordedDuration, setRecordedDuration] = useState(0);
  const [recoverableSessions, setRecoverableSessions] = useState<StoredRecordingSession[]>([]);

  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);
  const [transcribing, setTranscribing] = useState(false);
  const [progress, setProgress] = useState<TranscriptionProgress | null>(null);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const rafRef = useRef<number | null>(null);
  const clockIntervalRef = useRef<number | null>(null);

  // Timestamp-accurate duration tracking (never relies on setInterval increment alone)
  const activeStartTimestampRef = useRef<number | null>(null);
  const accumulatedMsRef = useRef<number>(0);

  const sessionIdRef = useRef<string | null>(null);
  const chunkIndexRef = useRef<number>(0);
  const totalBytesRef = useRef<number>(0);
  const mimeTypeRef = useRef<string>('audio/webm');

  const refreshDevices = useCallback(async () => {
    try {
      if (!navigator.mediaDevices?.enumerateDevices) return;
      const list = await navigator.mediaDevices.enumerateDevices();
      const audioInputs = list
        .filter((d) => d.kind === 'audioinput')
        .map((d, idx) => ({
          deviceId: d.deviceId,
          label: d.label || `Microphone ${idx + 1}`,
        }));
      setDevices(audioInputs);
    } catch {
      // Ignore device enumeration failure before permission grant
    }
  }, []);

  const loadRecoverableSessions = useCallback(async () => {
    try {
      const stored = await getAllStoredSessions();
      setRecoverableSessions(stored.filter((s) => s.chunkCount > 0));
    } catch {
      // IndexedDB unavailable
    }
  }, []);

  useEffect(() => {
    void refreshDevices();
    void loadRecoverableSessions();
  }, [refreshDevices, loadRecoverableSessions]);

  // Warn user before leaving tab while recording is active
  useEffect(() => {
    const isActive = status === 'recording' || status === 'paused';
    if (!isActive || !settings.warnOnTabCloseWhileRecording) return;

    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [status, settings.warnOnTabCloseWhileRecording]);

  const stopVisualizationAndStream = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (clockIntervalRef.current !== null) {
      window.clearInterval(clockIntervalRef.current);
      clockIntervalRef.current = null;
    }
    if (audioContextRef.current) {
      void audioContextRef.current.close().catch(() => {});
      audioContextRef.current = null;
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((track) => track.stop());
      mediaStreamRef.current = null;
    }
    analyserRef.current = null;
    setInputLevel(0);
    setWaveformBars(Array(44).fill(12));
  }, []);

  useEffect(() => {
    return () => {
      stopVisualizationAndStream();
    };
  }, [stopVisualizationAndStream]);

  const computeCurrentElapsedMs = () => {
    if (activeStartTimestampRef.current !== null) {
      return accumulatedMsRef.current + (Date.now() - activeStartTimestampRef.current);
    }
    return accumulatedMsRef.current;
  };

  const startClockAndVisualizer = () => {
    if (clockIntervalRef.current !== null) {
      window.clearInterval(clockIntervalRef.current);
    }
    // Interval only refreshes display; value always comes from real wall-clock timestamps
    clockIntervalRef.current = window.setInterval(() => {
      setElapsedSeconds(Math.floor(computeCurrentElapsedMs() / 1000));
    }, 250);

    const updateBars = () => {
      const analyser = analyserRef.current;
      if (!analyser) return;

      const data = new Uint8Array(analyser.frequencyBinCount);
      analyser.getByteFrequencyData(data);

      let sum = 0;
      for (let i = 0; i < data.length; i++) {
        sum += data[i];
      }
      const avg = data.length > 0 ? sum / data.length : 0;
      setInputLevel(Math.min(100, Math.round((avg / 140) * 100)));

      const step = Math.max(1, Math.floor(data.length / 44));
      const nextBars: number[] = [];
      for (let i = 0; i < 44; i++) {
        const val = data[i * step] ?? 0;
        nextBars.push(Math.max(10, Math.min(88, Math.round((val / 255) * 84) + 10)));
      }
      setWaveformBars(nextBars);
      rafRef.current = requestAnimationFrame(updateBars);
    };

    rafRef.current = requestAnimationFrame(updateBars);
  };

  const handleStartRecording = async () => {
    setErrorMessage(null);
    setInfoMessage(null);
    setRecordedBlob(null);

    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setErrorMessage(
        'Audio recording is not supported in this browser. Use Google Chrome or Microsoft Edge on desktop.'
      );
      return;
    }

    try {
      const constraints: MediaStreamConstraints = {
        audio:
          selectedDeviceId && selectedDeviceId !== 'default'
            ? { deviceId: { exact: selectedDeviceId }, echoCancellation: true, noiseSuppression: true }
            : { echoCancellation: true, noiseSuppression: true },
      };

      const stream = await navigator.mediaDevices.getUserMedia(constraints);
      mediaStreamRef.current = stream;
      await refreshDevices();

      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const audioCtx = new AudioCtx();
      audioContextRef.current = audioCtx;

      const source = audioCtx.createMediaStreamSource(stream);
      const analyser = audioCtx.createAnalyser();
      analyser.fftSize = 128;
      source.connect(analyser);
      analyserRef.current = analyser;

      const mimeType = selectSupportedMimeType();
      mimeTypeRef.current = mimeType;

      const recorder = new MediaRecorder(stream, { mimeType });
      mediaRecorderRef.current = recorder;

      const newSessionId = crypto.randomUUID();
      sessionIdRef.current = newSessionId;
      chunkIndexRef.current = 0;
      totalBytesRef.current = 0;
      accumulatedMsRef.current = 0;
      activeStartTimestampRef.current = Date.now();
      setElapsedSeconds(0);

      await saveRecordingSessionMeta({
        id: newSessionId,
        title: lectureTitle.trim() || 'Untitled Lecture',
        courseName: courseName.trim(),
        mimeType,
        startedAt: activeStartTimestampRef.current,
        elapsedMs: 0,
        updatedAt: Date.now(),
        chunkCount: 0,
        totalBytes: 0,
      });

      recorder.ondataavailable = async (event: BlobEvent) => {
        if (!event.data || event.data.size === 0 || !sessionIdRef.current) return;
        const idx = chunkIndexRef.current++;
        totalBytesRef.current += event.data.size;
        try {
          await appendRecordingChunk(sessionIdRef.current, idx, event.data);
          await saveRecordingSessionMeta({
            id: sessionIdRef.current,
            title: lectureTitle.trim() || 'Untitled Lecture',
            courseName: courseName.trim(),
            mimeType: mimeTypeRef.current,
            startedAt: activeStartTimestampRef.current ?? Date.now(),
            elapsedMs: computeCurrentElapsedMs(),
            updatedAt: Date.now(),
            chunkCount: chunkIndexRef.current,
            totalBytes: totalBytesRef.current,
          });
        } catch {
          // Non-fatal IndexedDB persistence warning
        }
      };

      recorder.onerror = () => {
        setStatus('interrupted');
        setErrorMessage(
          'Microphone capture was interrupted. Check your device connection or recover saved chunks below.'
        );
        stopVisualizationAndStream();
      };

      // 5-second timeslice keeps IndexedDB continuously updated for long lectures & background tab resilience
      recorder.start(5000);
      setStatus('recording');
      startClockAndVisualizer();
    } catch (err) {
      stopVisualizationAndStream();
      if (err instanceof DOMException && err.name === 'NotAllowedError') {
        setErrorMessage(
          'Microphone permission was denied. Allow microphone access in your browser site settings and try again.'
        );
      } else if (err instanceof DOMException && err.name === 'NotFoundError') {
        setErrorMessage('No microphone was detected on this device.');
      } else {
        setErrorMessage(
          err instanceof Error ? err.message : 'Unable to start microphone recording.'
        );
      }
    }
  };

  const handlePauseRecording = () => {
    const recorder = mediaRecorderRef.current;
    if (!recorder || recorder.state !== 'recording') return;
    if (activeStartTimestampRef.current !== null) {
      accumulatedMsRef.current += Date.now() - activeStartTimestampRef.current;
      activeStartTimestampRef.current = null;
    }
    recorder.pause();
    setElapsedSeconds(Math.floor(accumulatedMsRef.current / 1000));
    setStatus('paused');
  };

  const handleResumeRecording = () => {
    const recorder = mediaRecorderRef.current;
    if (!recorder || recorder.state !== 'paused') return;
    activeStartTimestampRef.current = Date.now();
    recorder.resume();
    setStatus('recording');
  };

  const handleStopRecording = async () => {
    const recorder = mediaRecorderRef.current;
    if (!recorder || (recorder.state !== 'recording' && recorder.state !== 'paused')) return;

    const finalDurationMs = computeCurrentElapsedMs();
    activeStartTimestampRef.current = null;
    accumulatedMsRef.current = finalDurationMs;
    const finalSeconds = Math.max(1, Math.round(finalDurationMs / 1000));
    setElapsedSeconds(finalSeconds);
    setRecordedDuration(finalSeconds);

    await new Promise<void>((resolve) => {
      recorder.onstop = () => resolve();
      recorder.stop();
    });

    stopVisualizationAndStream();
    setStatus('completed');

    if (sessionIdRef.current) {
      try {
        const { blob } = await assembleSessionAudioBlob(
          sessionIdRef.current,
          mimeTypeRef.current
        );
        setRecordedBlob(blob);
        setInfoMessage(
          `Recording stopped (${formatClock(finalSeconds)}, ${(blob.size / (1024 * 1024)).toFixed(2)} MB). Ready to transcribe with Gemini.`
        );
        await loadRecoverableSessions();
      } catch (err) {
        setErrorMessage(
          err instanceof Error ? err.message : 'Failed to assemble recorded audio from local storage.'
        );
      }
    }
  };

  const handleRecoverSession = async (session: StoredRecordingSession) => {
    setErrorMessage(null);
    try {
      const { blob } = await assembleSessionAudioBlob(session.id, session.mimeType);
      sessionIdRef.current = session.id;
      mimeTypeRef.current = session.mimeType;
      setLectureTitle(session.title);
      setCourseName(session.courseName);
      const secs = Math.max(1, Math.round(session.elapsedMs / 1000));
      setRecordedDuration(secs);
      setElapsedSeconds(secs);
      setRecordedBlob(blob);
      setStatus('completed');
      setInfoMessage(
        `Recovered "${session.title}" (${(blob.size / (1024 * 1024)).toFixed(2)} MB) from local storage.`
      );
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Could not recover saved audio.');
    }
  };

  const handleDiscardLocalSession = async (id: string) => {
    await deleteStoredRecordingSession(id);
    if (sessionIdRef.current === id) {
      setRecordedBlob(null);
      setStatus('idle');
      setElapsedSeconds(0);
    }
    await loadRecoverableSessions();
  };

  const handleTranscribeRecording = async () => {
    if (!recordedBlob || !user) return;
    setErrorMessage(null);
    setInfoMessage(null);
    setTranscribing(true);

    try {
      const ext = mimeTypeRef.current.includes('ogg')
        ? 'ogg'
        : mimeTypeRef.current.includes('mp4')
        ? 'm4a'
        : 'webm';

      const { transcript } = await saveRecordingAndTranscribe({
        userId: user.id,
        title: lectureTitle.trim() || `Lecture Recording ${new Date().toLocaleDateString()}`,
        courseName,
        audioBlob: recordedBlob,
        durationSeconds: recordedDuration || elapsedSeconds,
        sourceType: 'microphone',
        language: settings.defaultLanguage,
        fileName: `recording_${Date.now()}.${ext}`,
        autoCorrect: settings.autoCorrectAfterTranscription,
        onProgress: setProgress,
      });

      if (sessionIdRef.current) {
        await deleteStoredRecordingSession(sessionIdRef.current);
        await loadRecoverableSessions();
      }

      onOpenTranscript(transcript.id, 'editor');
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Transcription failed. Your audio remains saved locally.'
      );
    } finally {
      setTranscribing(false);
    }
  };

  const isRecordingOrPaused = status === 'recording' || status === 'paused';

  return (
    <div className="space-y-8">
      <div className="flex flex-col justify-between gap-4 border-b border-white/8 pb-6 sm:flex-row sm:items-end">
        <div>
          <p className="text-xs font-medium text-[#FF2D55]">Recording Studio</p>
          <h1 className="mt-1.5 font-display text-2xl font-bold tracking-tight text-white">
            Record Lecture
          </h1>
          <p className="mt-1.5 text-sm text-[#A1A1AA]">
            Capture clear lecture audio directly from your microphone while taking notes across tabs
            or desktop applications.
          </p>
        </div>

        <button
          type="button"
          onClick={() => onNavigate('upload')}
          disabled={isRecordingOrPaused || transcribing}
          className="rounded-lg border border-white/12 bg-[#14141D] px-4 py-2 text-xs font-medium text-white hover:border-white/25 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
        >
          Upload Audio Instead
        </button>
      </div>

      {/* Recovery Banner for Unfinished Local Recordings */}
      {recoverableSessions.length > 0 && status === 'idle' && (
        <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-5">
          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
            <div>
              <h2 className="font-display text-sm font-semibold text-white">
                Unfinished local recordings available
              </h2>
              <p className="mt-0.5 text-xs text-amber-200/80">
                Restore a saved recording from local browser storage or discard it.
              </p>
            </div>
          </div>

          <div className="mt-4 space-y-2">
            {recoverableSessions.map((sess) => (
              <div
                key={sess.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-white/10 bg-[#14141D] px-4 py-2.5 text-xs"
              >
                <div>
                  <span className="font-medium text-white">{sess.title}</span>
                  <span className="ml-2 text-[#A1A1AA] tabular-nums">
                    {(sess.totalBytes / (1024 * 1024)).toFixed(2)} MB ·{' '}
                    {formatClock(Math.round(sess.elapsedMs / 1000))}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void handleRecoverSession(sess)}
                    className="inline-flex items-center gap-1.5 rounded-md bg-[#FF2D55] px-3 py-1.5 font-semibold text-white hover:bg-[#E02448] cursor-pointer"
                  >
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Recover</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDiscardLocalSession(sess.id)}
                    className="inline-flex items-center gap-1.5 rounded-md border border-white/10 px-2.5 py-1.5 text-[#A1A1AA] hover:text-white cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Discard</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="rounded-xl border border-white/10 bg-[#191923] p-6 sm:p-8">
        <div className="grid gap-4 border-b border-white/8 pb-6 sm:grid-cols-2">
          <div>
            <label htmlFor="lecture-title" className="block text-xs font-medium text-white">
              Lecture Title
            </label>
            <input
              id="lecture-title"
              type="text"
              value={lectureTitle}
              onChange={(e) => setLectureTitle(e.target.value)}
              disabled={transcribing}
              placeholder="e.g., Lecture 04 — Cellular Respiration & ATP Synthesis"
              className="mt-1.5 w-full rounded-lg border border-white/10 bg-[#14141D] px-3.5 py-2.5 text-sm text-white placeholder-[#A1A1AA]/50 focus:border-[#FF2D55] focus:outline-none disabled:opacity-60"
            />
          </div>

          <div>
            <label htmlFor="course-name" className="block text-xs font-medium text-white">
              Course or Subject
            </label>
            <input
              id="course-name"
              type="text"
              value={courseName}
              onChange={(e) => setCourseName(e.target.value)}
              disabled={transcribing}
              placeholder="e.g., BIO 204"
              className="mt-1.5 w-full rounded-lg border border-white/10 bg-[#14141D] px-3.5 py-2.5 text-sm text-white placeholder-[#A1A1AA]/50 focus:border-[#FF2D55] focus:outline-none disabled:opacity-60"
            />
          </div>
        </div>

        <div className="py-10 text-center">
          <p className="text-xs font-medium text-[#A1A1AA]">
            Status:{' '}
            <span className={status === 'recording' ? 'text-[#FF2D55] font-semibold' : 'text-white'}>
              {status === 'idle' && 'Ready'}
              {status === 'recording' && 'Recording in progress'}
              {status === 'paused' && 'Paused'}
              {status === 'completed' && 'Recording saved locally'}
              {status === 'interrupted' && 'Interrupted'}
            </span>
          </p>

          <div className="mt-4 font-mono text-5xl font-semibold tracking-tight tabular-nums text-white sm:text-6xl">
            {formatClock(elapsedSeconds)}
          </div>

          <div
            aria-label="Audio waveform visualizer"
            className="mx-auto mt-8 flex h-28 max-w-3xl items-center justify-center gap-1.5 rounded-xl border border-white/8 bg-[#14141D] px-6"
          >
            {waveformBars.map((barHeight, index) => (
              <div
                key={index}
                style={{ height: `${barHeight}px` }}
                className={`w-1 rounded-full transition-[height] duration-75 ${
                  status === 'recording' ? 'bg-[#FF2D55]' : 'bg-white/20'
                }`}
              />
            ))}
          </div>
        </div>

        <div className="flex flex-col items-center justify-between gap-6 border-t border-white/8 pt-6 lg:flex-row">
          <div className="flex w-full flex-col gap-3 sm:flex-row sm:items-center lg:w-auto">
            <div className="flex items-center gap-2.5">
              <label
                htmlFor="mic-select"
                className="text-xs font-medium text-[#A1A1AA] whitespace-nowrap"
              >
                Microphone:
              </label>
              <select
                id="mic-select"
                value={selectedDeviceId}
                onChange={(e) => setSelectedDeviceId(e.target.value)}
                disabled={isRecordingOrPaused || transcribing}
                className="max-w-[240px] rounded-lg border border-white/10 bg-[#14141D] px-3 py-2 text-xs text-white focus:border-[#FF2D55] focus:outline-none disabled:opacity-60"
              >
                <option value="default">Default System Microphone</option>
                {devices.map((dev) => (
                  <option key={dev.deviceId} value={dev.deviceId}>
                    {dev.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center gap-2 text-xs text-[#A1A1AA]">
              <Volume2 className="h-4 w-4 text-[#A1A1AA]" aria-hidden="true" />
              <span>Input Level:</span>
              <div className="h-2 w-24 overflow-hidden rounded-full bg-[#14141D]">
                <div
                  style={{ width: `${inputLevel}%` }}
                  className="h-full bg-[#FF2D55] transition-[width] duration-75"
                />
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-2.5">
            {!isRecordingOrPaused && (
              <button
                type="button"
                disabled={transcribing}
                onClick={() => void handleStartRecording()}
                className="inline-flex items-center gap-2 rounded-lg bg-[#FF2D55] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#E02448] transition-colors cursor-pointer disabled:opacity-60"
              >
                <Mic className="h-4 w-4" aria-hidden="true" />
                <span>{recordedBlob ? 'Record New' : 'Start'}</span>
              </button>
            )}

            {status === 'recording' && (
              <button
                type="button"
                onClick={handlePauseRecording}
                className="inline-flex items-center gap-2 rounded-lg border border-white/10 bg-[#14141D] px-3.5 py-2.5 text-xs font-medium text-white hover:border-white/25 transition-colors cursor-pointer"
              >
                <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Pause</span>
              </button>
            )}

            {status === 'paused' && (
              <button
                type="button"
                onClick={handleResumeRecording}
                className="inline-flex items-center gap-2 rounded-lg bg-[#FF2D55] px-3.5 py-2.5 text-xs font-semibold text-white hover:bg-[#E02448] transition-colors cursor-pointer"
              >
                <Play className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Resume</span>
              </button>
            )}

            {isRecordingOrPaused && (
              <button
                type="button"
                onClick={() => void handleStopRecording()}
                className="inline-flex items-center gap-2 rounded-lg border border-white/15 bg-[#14141D] px-4 py-2.5 text-xs font-semibold text-white hover:border-[#FF2D55] transition-colors cursor-pointer"
              >
                <Square className="h-3.5 w-3.5 text-[#FF2D55]" aria-hidden="true" />
                <span>Stop</span>
              </button>
            )}

            {recordedBlob && !isRecordingOrPaused && (
              <button
                type="button"
                disabled={transcribing}
                onClick={() => void handleTranscribeRecording()}
                className="inline-flex items-center gap-2 rounded-lg bg-[#FF2D55] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#E02448] transition-colors cursor-pointer disabled:opacity-60"
              >
                {transcribing ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                <span>{transcribing ? 'Transcribing...' : 'Save & Transcribe'}</span>
              </button>
            )}

            {recordedBlob && !isRecordingOrPaused && (
              <button
                type="button"
                onClick={() => {
                  const url = URL.createObjectURL(recordedBlob);
                  const a = document.createElement('a');
                  a.href = url;
                  a.download = `${(lectureTitle.trim() || 'lecture').replace(/\s+/g, '_')}.webm`;
                  a.click();
                  setTimeout(() => URL.revokeObjectURL(url), 1000);
                }}
                className="inline-flex items-center gap-2 rounded-lg border border-white/10 bg-[#14141D] px-3.5 py-2.5 text-xs font-medium text-white hover:border-white/25 transition-colors cursor-pointer"
              >
                <Save className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Download Audio</span>
              </button>
            )}
          </div>
        </div>

        {transcribing && progress && (
          <div className="mt-6 rounded-lg border border-white/10 bg-[#14141D] p-4 text-xs">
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

        {infoMessage && !errorMessage && (
          <div
            role="status"
            className="mt-6 rounded-lg border border-white/10 bg-[#14141D] p-3.5 text-xs leading-relaxed text-[#A1A1AA]"
          >
            {infoMessage}
          </div>
        )}

        {errorMessage && (
          <div
            role="alert"
            className="mt-6 flex items-start gap-2.5 rounded-lg border border-red-500/30 bg-red-500/10 p-3.5 text-xs leading-relaxed text-red-200"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" aria-hidden="true" />
            <span>{errorMessage}</span>
          </div>
        )}
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        <div className="rounded-xl border border-white/8 bg-[#14141D] p-6">
          <h2 className="font-display text-sm font-semibold text-white">
            Background Recording Support
          </h2>
          <p className="mt-2 text-xs leading-relaxed text-[#A1A1AA]">
            Keep your browser open on Windows 11 (Chrome or Microsoft Edge) while switching tabs,
            minimising the window, or taking notes in another application. Recording stops if the
            browser closes or your laptop sleeps.
          </p>
        </div>

        <div className="rounded-xl border border-white/8 bg-[#14141D] p-6">
          <h2 className="font-display text-sm font-semibold text-white">Local Backup Protection</h2>
          <p className="mt-2 text-xs leading-relaxed text-[#A1A1AA]">
            Audio chunks are saved locally in IndexedDB every 5 seconds during capture so
            unfinished recordings can be recovered after an interruption.
          </p>
        </div>
      </div>
    </div>
  );
}
