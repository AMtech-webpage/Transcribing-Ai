import {
  AlertCircle,
  Check,
  Copy,
  Loader2,
  Mic,
  Pause,
  Play,
  Radio,
  RotateCcw,
  Save,
  Sparkles,
  Square,
  Trash2,
  Volume2,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { CustomVocabularyPanel } from '../components/vocabulary/CustomVocabularyPanel';
import { useAuth } from '../context/AuthContext';
import { downsampleBufferTo16kHz, encodeWavFromFloat32 } from '../lib/audioChunker';
import {
  appendRecordingChunk,
  assembleSessionAudioBlob,
  deleteStoredRecordingSession,
  getAllStoredSessions,
  saveRecordingSessionMeta,
  type StoredRecordingSession,
} from '../lib/indexedDbAudio';
import {
  createLiveRecordingRecord,
  finalizeLiveRecording,
  saveRecordingAndTranscribe,
  transcribeLiveWavChunk,
  type TranscriptionProgress,
} from '../services/whisperxApi';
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

interface LiveTranscriptEntry {
  id: string;
  timestampLabel: string;
  startSeconds: number;
  text: string;
}

const TARGET_SAMPLE_RATE = 16000;
const VAD_RMS_THRESHOLD = 0.008;
const VAD_SILENCE_FLUSH_MS = 650;
const VAD_MAX_UTTERANCE_MS = 3800;
const VAD_MIN_UTTERANCE_MS = 320;
const VAD_PRE_ROLL_SAMPLES = Math.round(TARGET_SAMPLE_RATE * 0.35);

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

function concatFloat32Arrays(chunks: Float32Array[]): Float32Array {
  let totalLength = 0;
  for (const c of chunks) {
    totalLength += c.length;
  }
  const merged = new Float32Array(totalLength);
  let offset = 0;
  for (const c of chunks) {
    merged.set(c, offset);
    offset += c.length;
  }
  return merged;
}

export function RecordingWorkspacePage({
  settings,
  onNavigate,
  onOpenTranscript,
}: RecordingWorkspacePageProps) {
  const { user } = useAuth();

  const [lectureTitle, setLectureTitle] = useState('');
  const [courseName, setCourseName] = useState('');
  const [customKeyterms, setCustomKeyterms] = useState<string[]>([]);
  const [status, setStatus] = useState<RecordingStatus>('idle');
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [devices, setDevices] = useState<AudioDeviceItem[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState<string>('default');

  const [waveformBars, setWaveformBars] = useState<number[]>(() => Array(44).fill(12));
  const [inputLevel, setInputLevel] = useState(0);

  // Controlled solely from Settings (disabled by default)
  const liveTranscribeEnabled = settings.enableLiveTranscription;
  const [liveEntries, setLiveEntries] = useState<LiveTranscriptEntry[]>([]);
  const [livePhase, setLivePhase] = useState<'idle' | 'listening' | 'voice' | 'transcribing'>('idle');
  const [liveWarning, setLiveWarning] = useState<string | null>(null);
  const [copiedLive, setCopiedLive] = useState(false);

  const [recordedBlob, setRecordedBlob] = useState<Blob | null>(null);
  const [recordedAudioUrl, setRecordedAudioUrl] = useState<string | null>(null);
  const [isPlayingPlayback, setIsPlayingPlayback] = useState(false);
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
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const silentGainRef = useRef<GainNode | null>(null);
  const rafRef = useRef<number | null>(null);
  const clockIntervalRef = useRef<number | null>(null);
  const liveScrollRef = useRef<HTMLDivElement | null>(null);
  const audioPlayerRef = useRef<HTMLAudioElement | null>(null);

  // Timestamp-accurate duration tracking
  const activeStartTimestampRef = useRef<number | null>(null);
  const accumulatedMsRef = useRef<number>(0);

  // Local IndexedDB chunk refs
  const sessionIdRef = useRef<string | null>(null);
  const chunkIndexRef = useRef<number>(0);
  const totalBytesRef = useRef<number>(0);
  const mimeTypeRef = useRef<string>('audio/webm');

  // Mutable refs for audio callback & global shortcut safety (prevents stale closures)
  const statusRef = useRef<RecordingStatus>('idle');
  const recordedBlobRef = useRef<Blob | null>(null);
  const transcribingRef = useRef<boolean>(false);
  const completedSignatureRef = useRef<string | null>(null);
  const liveEnabledRef = useRef<boolean>(settings.enableLiveTranscription);
  const userIdRef = useRef<string | null>(user?.id ?? null);
  const lectureTitleRef = useRef<string>('');
  const courseNameRef = useRef<string>('');
  const customKeytermsRef = useRef<string[]>([]);
  const languageRef = useRef<string>(settings.defaultLanguage);

  // Live VAD & sequential transcription queue refs
  const preRollRef = useRef<Float32Array>(new Float32Array(0));
  const speechChunksRef = useRef<Float32Array[]>([]);
  const speechSamplesCountRef = useRef<number>(0);
  const isSpeakingRef = useRef<boolean>(false);
  const silenceMsRef = useRef<number>(0);
  const speechStartSecRef = useRef<number>(0);

  const liveQueueRef = useRef<Promise<void>>(Promise.resolve());
  const liveInFlightRef = useRef<number>(0);
  const liveRecordingIdRef = useRef<string | null>(null);
  const liveTranscriptIdRef = useRef<string | null>(null);
  const liveSegmentIndexRef = useRef<number>(0);
  const liveSegmentsTextRef = useRef<string[]>([]);
  const liveModelUsedRef = useRef<string>('nova-3');

  useEffect(() => {
    statusRef.current = status;
  }, [status]);

  useEffect(() => {
    recordedBlobRef.current = recordedBlob;
    setIsPlayingPlayback(false);
    if (!recordedBlob) {
      setRecordedAudioUrl(null);
      return;
    }
    const objectUrl = URL.createObjectURL(recordedBlob);
    setRecordedAudioUrl(objectUrl);
    return () => {
      URL.revokeObjectURL(objectUrl);
    };
  }, [recordedBlob]);

  useEffect(() => {
    transcribingRef.current = transcribing;
  }, [transcribing]);

  useEffect(() => {
    liveEnabledRef.current = liveTranscribeEnabled;
  }, [liveTranscribeEnabled]);

  useEffect(() => {
    userIdRef.current = user?.id ?? null;
  }, [user]);

  useEffect(() => {
    lectureTitleRef.current = lectureTitle;
  }, [lectureTitle]);

  useEffect(() => {
    courseNameRef.current = courseName;
  }, [courseName]);

  useEffect(() => {
    customKeytermsRef.current = customKeyterms;
  }, [customKeyterms]);

  useEffect(() => {
    languageRef.current = settings.defaultLanguage;
  }, [settings.defaultLanguage]);

  useEffect(() => {
    if (liveScrollRef.current) {
      liveScrollRef.current.scrollTop = liveScrollRef.current.scrollHeight;
    }
  }, [liveEntries]);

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
    if (processorRef.current) {
      processorRef.current.onaudioprocess = null;
      try {
        processorRef.current.disconnect();
      } catch {
        // Ignore disconnect error
      }
      processorRef.current = null;
    }
    if (silentGainRef.current) {
      try {
        silentGainRef.current.disconnect();
      } catch {
        // Ignore disconnect error
      }
      silentGainRef.current = null;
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

  const enqueueLiveSpeechSlice = useCallback(
    (samples: Float32Array, startSec: number, endSec: number) => {
      const uid = userIdRef.current;
      if (!uid || !liveEnabledRef.current) return;

      const minSamples = Math.round((VAD_MIN_UTTERANCE_MS / 1000) * TARGET_SAMPLE_RATE);
      if (samples.length < minSamples) return;

      const wavBlob = encodeWavFromFloat32(samples, TARGET_SAMPLE_RATE);

      liveInFlightRef.current += 1;
      setLivePhase('transcribing');

      liveQueueRef.current = liveQueueRef.current
        .then(async () => {
          try {
            if (!liveRecordingIdRef.current) {
              const rec = await createLiveRecordingRecord({
                userId: uid,
                title: lectureTitleRef.current,
                courseName: courseNameRef.current,
                mimeType: mimeTypeRef.current,
              });
              liveRecordingIdRef.current = rec.id;
            }

            const segIdx = liveSegmentIndexRef.current;
            const res = await transcribeLiveWavChunk({
              recordingId: liveRecordingIdRef.current,
              transcriptId: liveTranscriptIdRef.current,
              title: lectureTitleRef.current || `Live Lecture ${new Date().toLocaleDateString()}`,
              courseName: courseNameRef.current,
              keyterms: customKeytermsRef.current,
              language: languageRef.current,
              segmentIndex: segIdx,
              startSeconds: Number(startSec.toFixed(2)),
              endSeconds: Number(endSec.toFixed(2)),
              wavBlob,
            });

            if (res.transcriptId) {
              liveTranscriptIdRef.current = res.transcriptId;
            }
            liveModelUsedRef.current = res.modelUsed;

            if (!res.noSpeechDetected && res.text) {
              liveSegmentIndexRef.current = segIdx + 1;
              liveSegmentsTextRef.current.push(res.text);
              setLiveEntries((prev) => [
                ...prev,
                {
                  id: `${segIdx}-${Date.now()}`,
                  timestampLabel: formatClock(startSec),
                  startSeconds: Number(startSec.toFixed(2)),
                  text: res.text,
                },
              ]);
              setLiveWarning(null);
            }
          } catch (err) {
            setLiveWarning(
              err instanceof Error
                ? err.message
                : 'Live chunk transcription failed; audio is still being saved locally.'
            );
          } finally {
            liveInFlightRef.current = Math.max(0, liveInFlightRef.current - 1);
            if (liveInFlightRef.current === 0) {
              setLivePhase(
                statusRef.current === 'recording'
                  ? isSpeakingRef.current
                    ? 'voice'
                    : 'listening'
                  : 'idle'
              );
            }
          }
        })
        .catch(() => {
          liveInFlightRef.current = Math.max(0, liveInFlightRef.current - 1);
        });
    },
    []
  );

  const flushBufferedSpeech = useCallback(() => {
    if (speechChunksRef.current.length === 0) return;
    const merged = concatFloat32Arrays(speechChunksRef.current);
    const startSec = speechStartSecRef.current;
    const endSec = startSec + merged.length / TARGET_SAMPLE_RATE;
    speechChunksRef.current = [];
    speechSamplesCountRef.current = 0;
    isSpeakingRef.current = false;
    silenceMsRef.current = 0;
    enqueueLiveSpeechSlice(merged, startSec, endSec);
  }, [enqueueLiveSpeechSlice]);

  const startClockAndVisualizer = () => {
    if (clockIntervalRef.current !== null) {
      window.clearInterval(clockIntervalRef.current);
    }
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

  const resetLiveSessionState = () => {
    preRollRef.current = new Float32Array(0);
    speechChunksRef.current = [];
    speechSamplesCountRef.current = 0;
    isSpeakingRef.current = false;
    silenceMsRef.current = 0;
    speechStartSecRef.current = 0;
    liveQueueRef.current = Promise.resolve();
    liveInFlightRef.current = 0;
    liveRecordingIdRef.current = null;
    liveTranscriptIdRef.current = null;
    liveSegmentIndexRef.current = 0;
    liveSegmentsTextRef.current = [];
    setLiveEntries([]);
    setLiveWarning(null);
    setLivePhase('idle');
  };

  const handleStartRecording = async () => {
    setErrorMessage(null);
    setInfoMessage(null);
    setRecordedBlob(null);
    completedSignatureRef.current = null;
    resetLiveSessionState();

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

      // Only attach real-time 16 kHz VAD capture when explicitly enabled in Settings
      if (liveEnabledRef.current) {
        const processor = audioCtx.createScriptProcessor(4096, 1, 1);
        const silentGain = audioCtx.createGain();
        silentGain.gain.value = 0;
        source.connect(processor);
        processor.connect(silentGain);
        silentGain.connect(audioCtx.destination);
        processorRef.current = processor;
        silentGainRef.current = silentGain;

        processor.onaudioprocess = (audioEvent: AudioProcessingEvent) => {
          if (statusRef.current !== 'recording' || !liveEnabledRef.current) return;

          const inputChannel = audioEvent.inputBuffer.getChannelData(0);
          const downsampled = downsampleBufferTo16kHz(inputChannel, audioCtx.sampleRate);
          const frameMs = (downsampled.length / TARGET_SAMPLE_RATE) * 1000;

          let sumSq = 0;
          for (let i = 0; i < downsampled.length; i++) {
            sumSq += downsampled[i] * downsampled[i];
          }
          const rms = Math.sqrt(sumSq / Math.max(1, downsampled.length));

          if (rms >= VAD_RMS_THRESHOLD) {
            if (!isSpeakingRef.current) {
              isSpeakingRef.current = true;
              speechStartSecRef.current = computeCurrentElapsedMs() / 1000;
              if (liveInFlightRef.current === 0) {
                setLivePhase('voice');
              }
              if (preRollRef.current.length > 0) {
                speechChunksRef.current.push(preRollRef.current);
                speechSamplesCountRef.current += preRollRef.current.length;
                preRollRef.current = new Float32Array(0);
              }
            }

            silenceMsRef.current = 0;
            speechChunksRef.current.push(downsampled);
            speechSamplesCountRef.current += downsampled.length;

            const bufferedMs = (speechSamplesCountRef.current / TARGET_SAMPLE_RATE) * 1000;
            if (bufferedMs >= VAD_MAX_UTTERANCE_MS) {
              flushBufferedSpeech();
            }
          } else if (isSpeakingRef.current) {
            speechChunksRef.current.push(downsampled);
            speechSamplesCountRef.current += downsampled.length;
            silenceMsRef.current += frameMs;

            if (silenceMsRef.current >= VAD_SILENCE_FLUSH_MS) {
              flushBufferedSpeech();
              if (liveInFlightRef.current === 0) {
                setLivePhase('listening');
              }
            }
          } else {
            // Maintain a 350ms pre-roll ring so the first syllable of speech is never clipped
            const combined = concatFloat32Arrays([preRollRef.current, downsampled]);
            preRollRef.current =
              combined.length > VAD_PRE_ROLL_SAMPLES
                ? combined.slice(combined.length - VAD_PRE_ROLL_SAMPLES)
                : combined;
          }
        };
      }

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
            title: lectureTitleRef.current.trim() || 'Untitled Lecture',
            courseName: courseNameRef.current.trim(),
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
        statusRef.current = 'interrupted';
        setStatus('interrupted');
        setErrorMessage(
          'Microphone capture was interrupted. Check your device connection or recover saved chunks below.'
        );
        stopVisualizationAndStream();
      };

      recorder.start(5000);
      statusRef.current = 'recording';
      setStatus('recording');
      if (liveTranscribeEnabled) {
        setLivePhase('listening');
      }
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
    flushBufferedSpeech();
    if (activeStartTimestampRef.current !== null) {
      accumulatedMsRef.current += Date.now() - activeStartTimestampRef.current;
      activeStartTimestampRef.current = null;
    }
    recorder.pause();
    setElapsedSeconds(Math.floor(accumulatedMsRef.current / 1000));
    statusRef.current = 'paused';
    setStatus('paused');
    setLivePhase('idle');
  };

  const handleResumeRecording = () => {
    const recorder = mediaRecorderRef.current;
    if (!recorder || recorder.state !== 'paused') return;
    activeStartTimestampRef.current = Date.now();
    recorder.resume();
    statusRef.current = 'recording';
    setStatus('recording');
    if (liveTranscribeEnabled) {
      setLivePhase('listening');
    }
  };

  const handleStopRecording = async () => {
    const recorder = mediaRecorderRef.current;
    if (!recorder || (recorder.state !== 'recording' && recorder.state !== 'paused')) return;

    statusRef.current = 'processing';
    flushBufferedSpeech();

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
    // Wait for any trailing live utterance still in flight to finish transcribing
    await liveQueueRef.current;

    statusRef.current = 'completed';
    setStatus('completed');
    setLivePhase('idle');

    if (sessionIdRef.current) {
      try {
        const { blob } = await assembleSessionAudioBlob(
          sessionIdRef.current,
          mimeTypeRef.current
        );
        setRecordedBlob(blob);
        setInfoMessage(
          liveSegmentsTextRef.current.length > 0
            ? `Recording stopped (${formatClock(finalSeconds)}, ${(blob.size / (1024 * 1024)).toFixed(2)} MB). Live transcript is ready — click Save & Open Transcript to finish.`
            : `Recording stopped (${formatClock(finalSeconds)}, ${(blob.size / (1024 * 1024)).toFixed(2)} MB). Ready to transcribe with Deepgram Nova-3.`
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
    completedSignatureRef.current = null;
    resetLiveSessionState();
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
      statusRef.current = 'completed';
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
      statusRef.current = 'idle';
      setStatus('idle');
      setElapsedSeconds(0);
    }
    await loadRecoverableSessions();
  };

  const handleTranscribeRecording = async () => {
    if (!recordedBlob || !user || transcribingRef.current) return;

    const signature = `${sessionIdRef.current ?? 'local'}:${recordedBlob.size}:${recordedDuration}`;
    if (completedSignatureRef.current === signature) {
      return;
    }

    transcribingRef.current = true;
    setErrorMessage(null);
    setInfoMessage(null);
    setTranscribing(true);

    try {
      const ext = mimeTypeRef.current.includes('ogg')
        ? 'ogg'
        : mimeTypeRef.current.includes('mp4')
        ? 'm4a'
        : 'webm';

      const finalTitle =
        lectureTitle.trim() || `Lecture Recording ${new Date().toLocaleDateString()}`;
      const durationSecs = recordedDuration || elapsedSeconds;
      const fileName = `recording_${Date.now()}.${ext}`;

      const result =
        liveRecordingIdRef.current && liveSegmentsTextRef.current.length > 0
          ? await finalizeLiveRecording({
              userId: user.id,
              recordingId: liveRecordingIdRef.current,
              transcriptId: liveTranscriptIdRef.current,
              title: finalTitle,
              courseName,
              keyterms: customKeyterms,
              audioBlob: recordedBlob,
              durationSeconds: durationSecs,
              language: settings.defaultLanguage,
              fileName,
              combinedRawText: liveSegmentsTextRef.current.join('\n\n'),
              segmentCount: liveSegmentsTextRef.current.length,
              modelUsed: liveModelUsedRef.current,
              autoCorrect: settings.autoCorrectAfterTranscription,
              onProgress: setProgress,
            })
          : await saveRecordingAndTranscribe({
              userId: user.id,
              title: finalTitle,
              courseName,
              keyterms: customKeyterms,
              audioBlob: recordedBlob,
              durationSeconds: durationSecs,
              sourceType: 'microphone',
              language: settings.defaultLanguage,
              fileName,
              autoCorrect: settings.autoCorrectAfterTranscription,
              onProgress: setProgress,
            });

      completedSignatureRef.current = signature;

      if (sessionIdRef.current) {
        await deleteStoredRecordingSession(sessionIdRef.current);
        await loadRecoverableSessions();
      }

      onOpenTranscript(result.transcript.id, 'editor');
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Transcription failed. Your audio remains saved locally.'
      );
    } finally {
      transcribingRef.current = false;
      setTranscribing(false);
    }
  };

  const handleCopyLiveTranscript = async () => {
    const text = liveEntries.map((e) => `[${e.timestampLabel}] ${e.text}`).join('\n\n');
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedLive(true);
      setTimeout(() => setCopiedLive(false), 2000);
    } catch {
      // Clipboard blocked
    }
  };

  const handleTogglePlayback = useCallback(() => {
    const audio = audioPlayerRef.current;
    if (!audio || !recordedAudioUrl) return;
    if (audio.paused) {
      void audio.play().catch(() => {
        setErrorMessage('Unable to play back the recorded audio in this browser.');
      });
    } else {
      audio.pause();
    }
  }, [recordedAudioUrl]);

  const handleSeekLiveTimestamp = useCallback(
    (seconds: number) => {
      const audio = audioPlayerRef.current;
      if (!audio || !recordedAudioUrl) return;
      audio.currentTime = Math.max(0, seconds);
      void audio.play().catch(() => {
        setErrorMessage('Unable to play back the recorded audio in this browser.');
      });
    },
    [recordedAudioUrl]
  );

  const shortcutHandlersRef = useRef({
    startRecording: handleStartRecording,
    stopRecording: handleStopRecording,
    pauseRecording: handlePauseRecording,
    resumeRecording: handleResumeRecording,
    togglePlayback: handleTogglePlayback,
  });

  shortcutHandlersRef.current = {
    startRecording: handleStartRecording,
    stopRecording: handleStopRecording,
    pauseRecording: handlePauseRecording,
    resumeRecording: handleResumeRecording,
    togglePlayback: handleTogglePlayback,
  };

  useEffect(() => {
    const isEditableElement = (target: EventTarget | null): boolean => {
      if (!(target instanceof HTMLElement)) return false;
      const tag = target.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
      return target.isContentEditable;
    };

    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      if (e.repeat) return;

      // Ctrl/Cmd + R: Toggle start/stop recording (prevents accidental page reload)
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'r') {
        e.preventDefault();
        if (transcribingRef.current) return;
        const current = statusRef.current;
        if (current === 'recording' || current === 'paused') {
          void shortcutHandlersRef.current.stopRecording();
        } else {
          void shortcutHandlersRef.current.startRecording();
        }
        return;
      }

      // Space: Play/pause recorded playback, or pause/resume active recording
      if (
        (e.code === 'Space' || e.key === ' ') &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey &&
        !e.shiftKey
      ) {
        if (isEditableElement(e.target)) return;
        if (
          e.target instanceof HTMLElement &&
          (e.target.tagName === 'BUTTON' || e.target.tagName === 'A')
        ) {
          return;
        }

        const current = statusRef.current;
        if (current === 'recording') {
          e.preventDefault();
          shortcutHandlersRef.current.pauseRecording();
          return;
        }
        if (current === 'paused') {
          e.preventDefault();
          shortcutHandlersRef.current.resumeRecording();
          return;
        }
        if (recordedBlobRef.current && !transcribingRef.current) {
          e.preventDefault();
          shortcutHandlersRef.current.togglePlayback();
        }
      }
    };

    window.addEventListener('keydown', handleGlobalKeyDown);
    return () => window.removeEventListener('keydown', handleGlobalKeyDown);
  }, []);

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
            Capture clear lecture audio in the background and transcribe your completed lecture with
            Deepgram Nova-3.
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

        <div className="pt-5">
          <CustomVocabularyPanel
            userId={user?.id}
            courseName={courseName}
            onCourseNameChange={setCourseName}
            onKeytermsChange={setCustomKeyterms}
            disabled={transcribing}
          />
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
              <>
                {recordedAudioUrl && (
                  <audio
                    ref={audioPlayerRef}
                    src={recordedAudioUrl}
                    onPlay={() => setIsPlayingPlayback(true)}
                    onPause={() => setIsPlayingPlayback(false)}
                    onEnded={() => setIsPlayingPlayback(false)}
                    className="hidden"
                  />
                )}
                <button
                  type="button"
                  disabled={!recordedAudioUrl}
                  onClick={handleTogglePlayback}
                  className="inline-flex items-center gap-2 rounded-lg border border-white/10 bg-[#14141D] px-3.5 py-2.5 text-xs font-medium text-white hover:border-white/25 transition-colors cursor-pointer disabled:opacity-60"
                >
                  {isPlayingPlayback ? (
                    <Pause className="h-3.5 w-3.5 text-[#FF2D55]" aria-hidden="true" />
                  ) : (
                    <Play className="h-3.5 w-3.5 text-[#FF2D55]" aria-hidden="true" />
                  )}
                  <span>{isPlayingPlayback ? 'Pause Playback' : 'Play Recording'}</span>
                </button>
              </>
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
                <span>
                  {transcribing
                    ? 'Saving...'
                    : liveEntries.length > 0
                    ? 'Save & Open Transcript'
                    : 'Save & Transcribe'}
                </span>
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

        <div className="mt-4 flex flex-wrap items-center justify-end gap-4 text-[11px] text-[#A1A1AA]">
          <span className="inline-flex items-center gap-1.5">
            <kbd className="rounded border border-white/15 bg-[#14141D] px-1.5 py-0.5 font-mono text-[10px] text-white">
              Ctrl/Cmd + R
            </kbd>
            <span>Start / Stop recording</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <kbd className="rounded border border-white/15 bg-[#14141D] px-1.5 py-0.5 font-mono text-[10px] text-white">
              Space
            </kbd>
            <span>Play / Pause playback or recording</span>
          </span>
        </div>

        {/* Live Transcript Feed */}
        {(liveTranscribeEnabled && (isRecordingOrPaused || liveEntries.length > 0 || liveWarning)) && (
          <div className="mt-6 rounded-xl border border-white/10 bg-[#14141D] p-5">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/8 pb-3">
              <div className="flex items-center gap-2.5">
                <Radio
                  className={`h-4 w-4 ${
                    livePhase === 'voice' || livePhase === 'transcribing'
                      ? 'text-[#FF2D55] animate-pulse'
                      : status === 'recording'
                      ? 'text-emerald-400'
                      : 'text-[#A1A1AA]'
                  }`}
                  aria-hidden="true"
                />
                <h2 className="font-display text-sm font-semibold text-white">Live Transcript</h2>
                <span className="text-[11px] text-[#A1A1AA]">
                  {livePhase === 'transcribing' && '· Transcribing voice with Deepgram...'}
                  {livePhase === 'voice' && '· Voice detected...'}
                  {livePhase === 'listening' && '· Listening for voice...'}
                  {livePhase === 'idle' && liveEntries.length > 0 && `· ${liveEntries.length} segments`}
                </span>
              </div>

              {liveEntries.length > 0 && (
                <button
                  type="button"
                  onClick={() => void handleCopyLiveTranscript()}
                  className="inline-flex items-center gap-1.5 rounded-md border border-white/10 bg-[#191923] px-2.5 py-1 text-[11px] font-medium text-white hover:border-white/25 transition-colors cursor-pointer"
                >
                  {copiedLive ? (
                    <Check className="h-3 w-3 text-emerald-400" aria-hidden="true" />
                  ) : (
                    <Copy className="h-3 w-3" aria-hidden="true" />
                  )}
                  <span>{copiedLive ? 'Copied' : 'Copy'}</span>
                </button>
              )}
            </div>

            {liveWarning && (
              <div
                role="alert"
                className="mt-3 flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200"
              >
                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{liveWarning}</span>
              </div>
            )}

            <div
              ref={liveScrollRef}
              className="mt-3 max-h-64 overflow-y-auto space-y-2.5 pr-1 text-sm leading-relaxed"
            >
              {liveEntries.length === 0 ? (
                <p className="py-4 text-center text-xs text-[#A1A1AA]">
                  {status === 'recording'
                    ? 'Start speaking — your words will appear here automatically after each phrase.'
                    : 'No live transcript captured yet.'}
                </p>
              ) : (
                liveEntries.map((entry) => (
                  <div key={entry.id} className="flex items-start gap-3">
                    {recordedAudioUrl && !isRecordingOrPaused ? (
                      <button
                        type="button"
                        onClick={() => handleSeekLiveTimestamp(entry.startSeconds)}
                        title={`Seek playback to ${entry.timestampLabel}`}
                        className="mt-0.5 inline-flex shrink-0 items-center gap-1 rounded border border-white/10 bg-[#191923] px-1.5 py-0.5 font-mono text-[11px] tabular-nums text-[#FF2D55] hover:border-[#FF2D55]/60 cursor-pointer"
                      >
                        <Play className="h-2.5 w-2.5" aria-hidden="true" />
                        <span>[{entry.timestampLabel}]</span>
                      </button>
                    ) : (
                      <span className="mt-0.5 shrink-0 font-mono text-[11px] tabular-nums text-[#FF2D55]">
                        [{entry.timestampLabel}]
                      </span>
                    )}
                    <p className="text-white/90">{entry.text}</p>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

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
