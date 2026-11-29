import type { PhaseMilestone, WhisperXSettings } from '../types/whisperx';

export const APP_IDENTITY = {
  name: 'WHISPERX',
  tagline: 'Every Word Matters.',
  description:
    'Intelligent lecture transcription and study workspace built for long-form speech capture, contextual accuracy, and grounded revision.',
} as const;

export const GROQ_CONFIG = {
  endpoint: 'https://api.groq.com/openai/v1/audio/transcriptions',
  preferredModel: 'whisper-large-v3' as const,
  fastModel: 'whisper-large-v3-turbo' as const,
  // Official Groq Speech-to-Text limits: 25 MB (Free Tier), 100 MB (Developer/Paid Tier)
  freeTierMaxFileBytes: 25 * 1024 * 1024,
  paidTierMaxFileBytes: 100 * 1024 * 1024,
  safeSegmentTargetMb: 20,
  supportedFormats: ['flac', 'mp3', 'mp4', 'mpeg', 'mpga', 'm4a', 'ogg', 'wav', 'webm'],
} as const;

export const GEMINI_CONFIG = {
  // Configurable model identifier; verified against provider availability during Phase 6 Edge Function deployment
  defaultModel: 'gemini-3.5-flash-lite',
  recommendedVerifiedFallbacks: ['gemini-3.1-flash-lite', 'gemini-4-hydrogen'],
} as const;

export const DEFAULT_SETTINGS: WhisperXSettings = {
  groqModel: GROQ_CONFIG.preferredModel,
  geminiModel: GEMINI_CONFIG.defaultModel,
  maxSegmentSizeMb: GROQ_CONFIG.safeSegmentTargetMb,
  defaultLanguage: 'en',
  exportFormat: 'md',
  autoCorrectAfterTranscription: true,
  warnOnTabCloseWhileRecording: true,
};

export const PHASE_ROADMAP: PhaseMilestone[] = [
  {
    phase: 1,
    title: 'Design System, Landing, Dashboard & Navigation',
    summary: 'Core architecture, obsidian/crimson design tokens, responsive shell, SQL schema, and environment contracts.',
    status: 'active',
  },
  {
    phase: 2,
    title: 'Microphone Recording & IndexedDB Persistence',
    summary: 'MediaRecorder API capture, device selection, live audio level metering, waveform rendering, and chunk persistence.',
    status: 'scheduled',
  },
  {
    phase: 3,
    title: 'Background Recording Resilience',
    summary: 'Timestamp-accurate duration tracking and uninterrupted capture across minimized Chrome/Edge and tab switches.',
    status: 'scheduled',
  },
  {
    phase: 4,
    title: 'Supabase Authentication, PostgreSQL & Storage',
    summary: 'Live sign-in/sign-up, RLS-protected user profiles, lecture records, and private audio bucket storage.',
    status: 'scheduled',
  },
  {
    phase: 5,
    title: 'Groq Whisper Transcription Pipeline',
    summary: 'Valid audio segment preparation under 25 MB limits, sequential/bounded Edge Function transcription, and retries.',
    status: 'scheduled',
  },
  {
    phase: 6,
    title: 'Gemini Contextual Correction Engine',
    summary: 'Three-view comparison (Original, AI-Corrected, Side-by-Side) preserving meaning and technical terminology.',
    status: 'scheduled',
  },
  {
    phase: 7,
    title: 'AI Lecture Assistant & Study Materials',
    summary: 'Transcript-grounded summaries, definitions, flashcards, practice questions, and source-distinguished Q&A.',
    status: 'scheduled',
  },
  {
    phase: 8,
    title: 'Exports & Windows 11 Performance Tuning',
    summary: 'Markdown/SRT/TXT/JSON exports, memory streaming optimizations, and final end-to-end verification.',
    status: 'scheduled',
  },
];

export function getEnvironmentReadiness() {
  const supabaseUrl = Boolean(import.meta.env.VITE_SUPABASE_URL);
  const supabaseAnonKey = Boolean(import.meta.env.VITE_SUPABASE_ANON_KEY);

  return {
    supabaseConfigured: supabaseUrl && supabaseAnonKey,
    supabaseUrlPresent: supabaseUrl,
    supabaseAnonKeyPresent: supabaseAnonKey,
  };
}
