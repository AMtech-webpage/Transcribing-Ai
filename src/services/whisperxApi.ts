import { prepareAudioSegmentsForGemini } from '../lib/audioChunker';
import { getSupabaseClient } from '../lib/supabase';
import type {
  AISummary,
  Recording,
  StudyNote,
  Transcript,
  TranscriptSegment,
} from '../types/whisperx';

export interface DashboardSnapshot {
  recordings: Recording[];
  transcripts: Transcript[];
  summaries: AISummary[];
  studyNotes: StudyNote[];
}

export interface TranscriptionProgress {
  completedSegments: number;
  totalSegments: number;
  currentStepLabel: string;
}

export interface CorrectionResult {
  correctedText: string;
  uncertainSpans: Array<{ original: string; suggested: string; reason: string }>;
  modelUsed: string;
}

export interface LectureSummaryResult {
  shortSummary: string;
  detailedSummary: string;
  topics: string[];
  importantPoints: string[];
  keyConcepts: Array<{ term: string; definition: string }>;
  examples: string[];
  modelUsed: string;
}

export interface StudyMaterialResult {
  noteType: 'detailed_notes' | 'flashcards' | 'practice_questions' | 'revision_sheet';
  title: string;
  sections: Array<{ heading: string; bullets: string[] }>;
  flashcards: Array<{ front: string; back: string }>;
  practiceQuestions: Array<{
    question: string;
    options?: string[];
    answer: string;
    explanation: string;
  }>;
  modelUsed: string;
}

async function parseEdgeFunctionError(error: unknown, data: unknown): Promise<string> {
  if (data && typeof data === 'object' && 'error' in data && typeof (data as { error: unknown }).error === 'string') {
    return (data as { error: string }).error;
  }

  if (error && typeof error === 'object') {
    const errObj = error as { message?: string; context?: Response };
    if (errObj.context instanceof Response) {
      try {
        const text = await errObj.context.text();
        const parsed = JSON.parse(text) as { error?: string; message?: string };
        if (parsed.error) return parsed.error;
        if (parsed.message) return parsed.message;
      } catch {
        // Ignore parse failures
      }
    }
    if (errObj.message) return errObj.message;
  }

  return 'An unexpected error occurred while communicating with the server.';
}

async function invokeEdgeFunction<T>(functionName: string, body: Record<string, unknown>): Promise<T> {
  const client = getSupabaseClient();
  const { data, error } = await client.functions.invoke(functionName, { body });

  if (error) {
    const message = await parseEdgeFunctionError(error, data);
    throw new Error(message);
  }

  if (data && typeof data === 'object' && 'error' in data && typeof (data as { error: unknown }).error === 'string') {
    throw new Error((data as { error: string }).error);
  }

  return data as T;
}

export async function fetchUserWorkspaceData(): Promise<DashboardSnapshot> {
  const client = getSupabaseClient();

  const [recordingsRes, transcriptsRes, summariesRes, notesRes] = await Promise.all([
    client.from('recordings').select('*').order('created_at', { ascending: false }),
    client.from('transcripts').select('*').order('created_at', { ascending: false }),
    client.from('ai_summaries').select('*').order('created_at', { ascending: false }),
    client.from('study_notes').select('*').order('created_at', { ascending: false }),
  ]);

  if (recordingsRes.error) throw new Error(recordingsRes.error.message);
  if (transcriptsRes.error) throw new Error(transcriptsRes.error.message);
  if (summariesRes.error) throw new Error(summariesRes.error.message);
  if (notesRes.error) throw new Error(notesRes.error.message);

  return {
    recordings: (recordingsRes.data as Recording[]) ?? [],
    transcripts: (transcriptsRes.data as Transcript[]) ?? [],
    summaries: (summariesRes.data as AISummary[]) ?? [],
    studyNotes: (notesRes.data as StudyNote[]) ?? [],
  };
}

export async function fetchTranscriptSegments(
  transcriptId: string
): Promise<TranscriptSegment[]> {
  const client = getSupabaseClient();
  const { data, error } = await client
    .from('transcript_segments')
    .select('*')
    .eq('transcript_id', transcriptId)
    .order('segment_index', { ascending: true });

  if (error) throw new Error(error.message);
  return (data as TranscriptSegment[]) ?? [];
}

export async function saveRecordingAndTranscribe(params: {
  userId: string;
  title: string;
  courseName?: string;
  audioBlob: Blob;
  durationSeconds: number;
  sourceType: 'microphone' | 'upload';
  language: string;
  fileName: string;
  autoCorrect: boolean;
  onProgress?: (progress: TranscriptionProgress) => void;
}): Promise<{ recording: Recording; transcript: Transcript }> {
  const client = getSupabaseClient();
  const cleanTitle = params.title.trim() || 'Untitled Lecture';

  // 1. Create initial recording row
  const { data: recData, error: recError } = await client
    .from('recordings')
    .insert({
      user_id: params.userId,
      title: cleanTitle,
      course_name: params.courseName?.trim() || null,
      duration_seconds: Math.max(0, Math.round(params.durationSeconds)),
      file_size_bytes: params.audioBlob.size,
      mime_type: (params.audioBlob.type || 'audio/webm').split(';')[0],
      source_type: params.sourceType,
      status: 'processing',
      segment_count: 1,
    })
    .select('*')
    .single();

  if (recError || !recData) {
    throw new Error(recError?.message ?? 'Failed to create recording entry in database.');
  }

  const recording = recData as Recording;

  try {
    // 2. Upload audio to private Supabase Storage bucket
    params.onProgress?.({
      completedSegments: 0,
      totalSegments: 1,
      currentStepLabel: 'Uploading audio securely to storage...',
    });

    const storagePath = `${params.userId}/${recording.id}/${params.fileName}`;
    const { error: uploadError } = await client.storage
      .from('lecture-audio')
      .upload(storagePath, params.audioBlob, {
        contentType: recording.mime_type,
        upsert: true,
      });

    if (!uploadError) {
      await client
        .from('recordings')
        .update({ storage_path: storagePath })
        .eq('id', recording.id);
      recording.storage_path = storagePath;
    }

    // 3. Prepare valid audio segments for Gemini
    params.onProgress?.({
      completedSegments: 0,
      totalSegments: 1,
      currentStepLabel: 'Preparing audio segments for Gemini transcription...',
    });

    const segments = await prepareAudioSegmentsForGemini(
      params.audioBlob,
      params.durationSeconds
    );

    await client
      .from('recordings')
      .update({ segment_count: segments.length })
      .eq('id', recording.id);

    // 4. Transcribe segments sequentially via Supabase Edge Function
    let transcriptId: string | null = null;
    let modelUsed = 'gemini-3.5-transcribe';
    const segmentTexts: string[] = [];

    for (let i = 0; i < segments.length; i++) {
      const seg = segments[i];
      params.onProgress?.({
        completedSegments: i,
        totalSegments: segments.length,
        currentStepLabel: `Transcribing segment ${i + 1} of ${segments.length}...`,
      });

      interface SegmentTranscriptionResponse {
        transcriptId: string | null;
        segmentIndex: number;
        text: string;
        modelUsed: string;
      }

      const res: SegmentTranscriptionResponse = await invokeEdgeFunction<SegmentTranscriptionResponse>(
        'transcribe-audio',
        {
          recordingId: recording.id,
          transcriptId,
          title: cleanTitle,
          language: params.language,
          segmentIndex: seg.segmentIndex,
          startSeconds: seg.startSeconds,
          endSeconds: seg.endSeconds,
          mimeType: seg.mimeType,
          audioBase64: seg.base64,
        }
      );

      if (res.transcriptId) {
        transcriptId = res.transcriptId;
      }
      modelUsed = res.modelUsed;
      segmentTexts.push(res.text);
    }

    const combinedRawText = segmentTexts.join('\n\n').trim();
    const wordCount = combinedRawText ? combinedRawText.split(/\s+/).length : 0;

    let finalTranscript: Transcript | null = null;
    if (transcriptId) {
      const { data: updatedTx, error: txErr } = await client
        .from('transcripts')
        .update({
          raw_text: combinedRawText,
          word_count: wordCount,
          transcription_model: modelUsed,
        })
        .eq('id', transcriptId)
        .select('*')
        .single();

      if (txErr) throw new Error(txErr.message);
      finalTranscript = updatedTx as Transcript;
    } else {
      const { data: createdTx, error: txErr } = await client
        .from('transcripts')
        .insert({
          recording_id: recording.id,
          user_id: params.userId,
          title: cleanTitle,
          language: params.language === 'auto' ? 'en' : params.language,
          transcription_model: modelUsed,
          raw_text: combinedRawText,
          word_count: wordCount,
        })
        .select('*')
        .single();

      if (txErr || !createdTx) {
        throw new Error(txErr?.message ?? 'Failed to save transcript.');
      }
      finalTranscript = createdTx as Transcript;
    }

    // 5. Optional automatic intelligent correction via Gemini
    if (params.autoCorrect && combinedRawText) {
      params.onProgress?.({
        completedSegments: segments.length,
        totalSegments: segments.length,
        currentStepLabel: 'Applying intelligent grammar & terminology correction...',
      });

      try {
        const correction = await correctTranscriptWithGemini({
          transcriptId: finalTranscript.id,
          transcriptText: combinedRawText,
        });
        finalTranscript = {
          ...finalTranscript,
          corrected_text: correction.correctedText,
          intelligence_model: correction.modelUsed,
          is_corrected: true,
        };
      } catch {
        // Keep raw transcript if automatic correction hits a transient error
      }
    }

    await client
      .from('recordings')
      .update({ status: 'completed', error_message: null })
      .eq('id', recording.id);

    recording.status = 'completed';

    params.onProgress?.({
      completedSegments: segments.length,
      totalSegments: segments.length,
      currentStepLabel: 'Transcription complete.',
    });

    return { recording, transcript: finalTranscript };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Transcription failed.';
    await client
      .from('recordings')
      .update({ status: 'failed', error_message: message })
      .eq('id', recording.id);
    throw err;
  }
}

export async function correctTranscriptWithGemini(params: {
  transcriptId?: string;
  transcriptText: string;
}): Promise<CorrectionResult> {
  return invokeEdgeFunction<CorrectionResult>('gemini-intelligence', {
    action: 'correct_transcript',
    transcriptId: params.transcriptId,
    transcriptText: params.transcriptText,
  });
}

export async function summarizeLectureWithGemini(params: {
  transcriptId?: string;
  title: string;
  transcriptText: string;
}): Promise<LectureSummaryResult> {
  return invokeEdgeFunction<LectureSummaryResult>('gemini-intelligence', {
    action: 'summarize_lecture',
    transcriptId: params.transcriptId,
    title: params.title,
    transcriptText: params.transcriptText,
  });
}

export async function generateStudyMaterialsWithGemini(params: {
  transcriptId?: string;
  title: string;
  transcriptText: string;
  noteType: 'detailed_notes' | 'flashcards' | 'practice_questions' | 'revision_sheet';
}): Promise<StudyMaterialResult> {
  return invokeEdgeFunction<StudyMaterialResult>('gemini-intelligence', {
    action: 'generate_study_materials',
    transcriptId: params.transcriptId,
    title: params.title,
    transcriptText: params.transcriptText,
    noteType: params.noteType,
  });
}

export async function askLectureQuestionWithGemini(params: {
  title: string;
  transcriptText: string;
  question: string;
  history: Array<{ role: 'user' | 'assistant'; text: string }>;
}): Promise<{ answer: string; modelUsed: string }> {
  return invokeEdgeFunction<{ answer: string; modelUsed: string }>('gemini-intelligence', {
    action: 'ask_question',
    title: params.title,
    transcriptText: params.transcriptText,
    question: params.question,
    history: params.history,
  });
}

export async function checkGeminiEdgeHealth(): Promise<{
  ok: boolean;
  geminiApiKeyConfigured: boolean;
  transcriptionModel: string;
  intelligenceModel: string;
}> {
  return invokeEdgeFunction('gemini-intelligence', {
    action: 'health_check',
  });
}

export async function updateTranscriptContent(params: {
  transcriptId: string;
  title: string;
  rawText: string;
  correctedText: string | null;
}): Promise<Transcript> {
  const client = getSupabaseClient();
  const activeText = params.correctedText ?? params.rawText;
  const wordCount = activeText.trim() ? activeText.trim().split(/\s+/).length : 0;

  const { data, error } = await client
    .from('transcripts')
    .update({
      title: params.title.trim() || 'Untitled Lecture',
      raw_text: params.rawText,
      corrected_text: params.correctedText,
      is_corrected: Boolean(params.correctedText),
      word_count: wordCount,
    })
    .eq('id', params.transcriptId)
    .select('*')
    .single();

  if (error || !data) {
    throw new Error(error?.message ?? 'Failed to save transcript changes.');
  }

  return data as Transcript;
}

export async function renameRecordingAndTranscript(params: {
  recordingId: string;
  transcriptId?: string;
  newTitle: string;
}): Promise<void> {
  const client = getSupabaseClient();
  const cleanTitle = params.newTitle.trim();
  if (!cleanTitle) throw new Error('Title cannot be empty.');

  const { error: recErr } = await client
    .from('recordings')
    .update({ title: cleanTitle })
    .eq('id', params.recordingId);
  if (recErr) throw new Error(recErr.message);

  if (params.transcriptId) {
    const { error: txErr } = await client
      .from('transcripts')
      .update({ title: cleanTitle })
      .eq('id', params.transcriptId);
    if (txErr) throw new Error(txErr.message);
  }
}

export async function deleteRecordingCascade(params: {
  recordingId: string;
  storagePath?: string | null;
}): Promise<void> {
  const client = getSupabaseClient();

  if (params.storagePath) {
    await client.storage.from('lecture-audio').remove([params.storagePath]);
  }

  const { error } = await client.from('recordings').delete().eq('id', params.recordingId);
  if (error) throw new Error(error.message);
}
