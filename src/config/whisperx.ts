import type { WhisperXSettings } from '../types/whisperx';

export const APP_IDENTITY = {
  name: 'WHISPERX',
  tagline: 'Every Word Matters.',
  description:
    'Record lectures, transform speech into accurate transcripts, and turn your recordings into organised study materials with AI.',
} as const;

export const AI_CONFIG = {
  transcriptionModel: 'nova-3',
  intelligenceModel: 'gemini-4-hydrogen',
  supportedAudioFormats: ['wav', 'mp3', 'aiff', 'aac', 'ogg', 'flac', 'm4a', 'webm', 'mp4'],
} as const;

export const DEFAULT_SETTINGS: WhisperXSettings = {
  transcriptionModel: AI_CONFIG.transcriptionModel,
  intelligenceModel: AI_CONFIG.intelligenceModel,
  defaultLanguage: 'en',
  exportFormat: 'pdf',
  autoCorrectAfterTranscription: true,
  warnOnTabCloseWhileRecording: true,
  enableLiveTranscription: false,
};

export function getEnvironmentReadiness() {
  const supabaseUrl = Boolean(import.meta.env.VITE_SUPABASE_URL);
  const supabasePublishableKey = Boolean(import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY);

  return {
    supabaseConfigured: supabaseUrl && supabasePublishableKey,
    supabaseUrlPresent: supabaseUrl,
    supabasePublishableKeyPresent: supabasePublishableKey,
  };
}
