export type AppRoute =
  | 'landing'
  | 'login'
  | 'signup'
  | 'forgot-password'
  | 'reset-password'
  | 'dashboard'
  | 'record'
  | 'upload'
  | 'editor'
  | 'library'
  | 'assistant'
  | 'settings'
  | 'profile';

export type TranscriptViewMode = 'original' | 'corrected' | 'comparison';

export type RecordingStatus =
  | 'idle'
  | 'recording'
  | 'paused'
  | 'interrupted'
  | 'processing'
  | 'completed'
  | 'failed';

export type SegmentProcessingStatus =
  | 'pending'
  | 'uploading'
  | 'transcribing'
  | 'completed'
  | 'failed';

export interface Profile {
  id: string;
  full_name: string;
  email: string;
  institution?: string | null;
  preferred_language: string;
  created_at: string;
  updated_at: string;
}

export interface Recording {
  id: string;
  user_id: string;
  title: string;
  course_name?: string | null;
  duration_seconds: number;
  file_size_bytes: number;
  mime_type: string;
  storage_path?: string | null;
  source_type: 'microphone' | 'upload';
  status: RecordingStatus;
  segment_count: number;
  error_message?: string | null;
  created_at: string;
  updated_at: string;
}

export interface WordTiming {
  word: string;
  start: number;
  end: number;
  confidence?: number;
  speaker?: number;
}

export interface TranscriptSegment {
  id: string;
  transcript_id: string;
  recording_id: string;
  segment_index: number;
  start_seconds: number;
  end_seconds: number;
  speaker_label?: string | null;
  original_text: string;
  corrected_text?: string | null;
  confidence_flag?: 'high' | 'uncertain';
  correction_status: 'pending' | 'accepted' | 'rejected' | 'edited';
  processing_status: SegmentProcessingStatus;
  error_message?: string | null;
  word_timings?: WordTiming[];
}

export interface UncertainCorrectionSpan {
  original: string;
  suggested: string;
  reason: string;
}

export interface CourseVocabulary {
  id: string;
  user_id: string;
  course_name: string;
  lecturer_names: string[];
  terms: string[];
  created_at: string;
  updated_at: string;
}

export interface Transcript {
  id: string;
  recording_id: string;
  user_id: string;
  title: string;
  language: string;
  transcription_model: string;
  intelligence_model?: string | null;
  raw_text: string;
  corrected_text?: string | null;
  word_count: number;
  is_corrected: boolean;
  uncertain_spans?: UncertainCorrectionSpan[];
  created_at: string;
  updated_at: string;
}

export interface AISummary {
  id: string;
  transcript_id: string;
  user_id: string;
  summary_text: string;
  topics: string[];
  key_concepts: Array<{ term: string; definition: string }>;
  examples: string[];
  model_used: string;
  created_at: string;
}

export interface StudyNote {
  id: string;
  transcript_id: string;
  user_id: string;
  note_type: 'detailed_notes' | 'flashcards' | 'practice_questions' | 'revision_sheet';
  title: string;
  content_json: unknown;
  created_at: string;
  updated_at: string;
}

export interface WhisperXSettings {
  transcriptionModel: string;
  intelligenceModel: string;
  defaultLanguage: string;
  exportFormat: 'txt' | 'pdf' | 'docx';
  autoCorrectAfterTranscription: boolean;
  warnOnTabCloseWhileRecording: boolean;
  enableLiveTranscription: boolean;
}
