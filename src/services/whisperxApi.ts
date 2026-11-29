import { blobToBase64, prepareAudioSegmentsForTranscription } from '../lib/audioChunker';
import { getSupabaseClient } from '../lib/supabase';
import type {
  AISummary,
  CourseVocabulary,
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

export async function fetchCourseVocabularies(): Promise<CourseVocabulary[]> {
  const client = getSupabaseClient();
  const { data, error } = await client
    .from('course_vocabularies')
    .select('*')
    .order('updated_at', { ascending: false });

  if (error) {
    // Gracefully fall back if migration 0002 hasn't been executed yet
    if (error.code === '42P01' || error.message.toLowerCase().includes('course_vocabularies')) {
      return [];
    }
    throw new Error(error.message);
  }
  return (data as CourseVocabulary[]) ?? [];
}

function cleanUniqueTerms(items: string[]): string[] {
  const seen = new Set<string>();
  const cleaned: string[] = [];
  for (const item of items) {
    const trimmed = item.trim().replace(/\s+/g, ' ');
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    cleaned.push(trimmed);
  }
  return cleaned;
}

export async function upsertCourseVocabulary(params: {
  userId: string;
  courseName: string;
  lecturerNames: string[];
  terms: string[];
}): Promise<CourseVocabulary> {
  const client = getSupabaseClient();
  const cleanCourse = params.courseName.trim();
  if (!cleanCourse) {
    throw new Error('Course name is required to save custom vocabulary.');
  }

  const lecturerNames = cleanUniqueTerms(params.lecturerNames);
  const terms = cleanUniqueTerms(params.terms);
  const courseKey = cleanCourse.toLowerCase();

  const { data: existing, error: lookupError } = await client
    .from('course_vocabularies')
    .select('id')
    .eq('user_id', params.userId)
    .eq('course_name_key', courseKey)
    .maybeSingle();

  if (lookupError) {
    throw new Error(
      lookupError.code === '42P01'
        ? 'The course_vocabularies table is missing. Run migration 0002_vocabulary_and_review.sql in Supabase first.'
        : lookupError.message
    );
  }

  if (existing?.id) {
    const { data, error } = await client
      .from('course_vocabularies')
      .update({
        course_name: cleanCourse,
        lecturer_names: lecturerNames,
        terms,
      })
      .eq('id', existing.id)
      .select('*')
      .single();

    if (error || !data) {
      throw new Error(error?.message ?? 'Failed to update course vocabulary.');
    }
    return data as CourseVocabulary;
  }

  const { data, error } = await client
    .from('course_vocabularies')
    .insert({
      user_id: params.userId,
      course_name: cleanCourse,
      lecturer_names: lecturerNames,
      terms,
    })
    .select('*')
    .single();

  if (error || !data) {
    throw new Error(error?.message ?? 'Failed to save course vocabulary.');
  }
  return data as CourseVocabulary;
}

export async function deleteCourseVocabulary(id: string): Promise<void> {
  const client = getSupabaseClient();
  const { error } = await client.from('course_vocabularies').delete().eq('id', id);
  if (error) throw new Error(error.message);
}

export async function getRecordingAudioSignedUrl(storagePath: string): Promise<string> {
  const client = getSupabaseClient();
  const { data, error } = await client.storage
    .from('lecture-audio')
    .createSignedUrl(storagePath, 3600);

  if (error || !data?.signedUrl) {
    throw new Error(error?.message ?? 'Unable to generate audio playback link.');
  }
  return data.signedUrl;
}

async function resolveVocabularyTerms(
  userId: string,
  courseName?: string,
  inlineTerms?: string[]
): Promise<string[]> {
  const combined: string[] = [...(inlineTerms ?? [])];
  const cleanCourse = courseName?.trim();
  if (cleanCourse) {
    combined.push(cleanCourse);
    try {
      const client = getSupabaseClient();
      const { data } = await client
        .from('course_vocabularies')
        .select('course_name, lecturer_names, terms')
        .eq('user_id', userId)
        .eq('course_name_key', cleanCourse.toLowerCase())
        .maybeSingle();

      if (data) {
        if (Array.isArray(data.lecturer_names)) {
          combined.push(...(data.lecturer_names as string[]));
        }
        if (Array.isArray(data.terms)) {
          combined.push(...(data.terms as string[]));
        }
      }
    } catch {
      // Ignore if course_vocabularies table is not yet migrated
    }
  }
  return cleanUniqueTerms(combined).slice(0, 100);
}

const inFlightTranscriptions = new Set<string>();

export async function saveRecordingAndTranscribe(params: {
  userId: string;
  title: string;
  courseName?: string;
  keyterms?: string[];
  audioBlob: Blob;
  durationSeconds: number;
  sourceType: 'microphone' | 'upload';
  language: string;
  fileName: string;
  autoCorrect: boolean;
  onProgress?: (progress: TranscriptionProgress) => void;
}): Promise<{ recording: Recording; transcript: Transcript }> {
  const requestKey = `${params.userId}:${params.fileName}:${params.audioBlob.size}:${Math.round(
    params.durationSeconds
  )}`;
  if (inFlightTranscriptions.has(requestKey)) {
    throw new Error('Transcription is already in progress for this audio. Please wait.');
  }
  inFlightTranscriptions.add(requestKey);

  const client = getSupabaseClient();
  const cleanTitle = params.title.trim() || 'Untitled Lecture';

  // 1. Create initial recording row
  let recording: Recording | null = null;

  try {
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

    recording = recData as Recording;

    // 2. Upload audio to private Supabase Storage bucket
    params.onProgress?.({
      completedSegments: 0,
      totalSegments: 2,
      currentStepLabel: 'Uploading audio securely to Supabase Storage...',
    });

    const storagePath = `${params.userId}/${recording.id}/${params.fileName}`;
    const { error: uploadError } = await client.storage
      .from('lecture-audio')
      .upload(storagePath, params.audioBlob, {
        contentType: recording.mime_type,
        upsert: true,
      });

    let uploadedStoragePath: string | null = null;
    if (!uploadError) {
      uploadedStoragePath = storagePath;
      await client
        .from('recordings')
        .update({ storage_path: storagePath })
        .eq('id', recording.id);
      recording.storage_path = storagePath;
    }

    interface DeepgramTranscriptionResponse {
      transcriptId: string | null;
      segmentIndex: number;
      text: string;
      noSpeechDetected?: boolean;
      modelUsed: string;
      detectedLanguage?: string | null;
      durationSeconds?: number;
      paragraphsCount?: number;
      words?: Array<{ word: string; confidence?: number }>;
    }

    const resolvedKeyterms = await resolveVocabularyTerms(
      params.userId,
      params.courseName,
      params.keyterms
    );
    const lowConfidenceWordSet = new Set<string>();

    let transcriptId: string | null = null;
    let modelUsed = 'nova-3';
    let detectedLanguage: string | null = null;
    let combinedRawText = '';
    let totalSteps = 2;

    if (uploadedStoragePath) {
      // 3A. Preferred path: single Deepgram Nova-3 prerecorded call via signed Storage URL
      params.onProgress?.({
        completedSegments: 1,
        totalSegments: 2,
        currentStepLabel: 'Transcribing lecture with Deepgram Nova-3 (speaker diarization & timestamps)...',
      });

      const res: DeepgramTranscriptionResponse =
        await invokeEdgeFunction<DeepgramTranscriptionResponse>('transcribe-audio', {
        recordingId: recording.id,
        title: cleanTitle,
        courseName: params.courseName?.trim() || undefined,
        keyterms: resolvedKeyterms.length > 0 ? resolvedKeyterms : undefined,
        language: params.language,
        storagePath: uploadedStoragePath,
      });

      transcriptId = res.transcriptId;
      modelUsed = res.modelUsed || 'nova-3';
      detectedLanguage = res.detectedLanguage ?? null;
      if (Array.isArray(res.words)) {
        for (const w of res.words) {
          if (typeof w.confidence === 'number' && w.confidence < 0.78 && w.word) {
            lowConfidenceWordSet.add(w.word);
          }
        }
      }
      if (res.text && !res.noSpeechDetected) {
        combinedRawText = res.text.trim();
      }
      if (res.paragraphsCount && res.paragraphsCount > 0) {
        await client
          .from('recordings')
          .update({
            segment_count: res.paragraphsCount,
            ...(res.durationSeconds && !recording.duration_seconds
              ? { duration_seconds: Math.round(res.durationSeconds) }
              : {}),
          })
          .eq('id', recording.id);
      }
    } else {
      // 3B. Fallback path if Storage upload fails: split into WAV segments and send inline
      params.onProgress?.({
        completedSegments: 0,
        totalSegments: 1,
        currentStepLabel: 'Preparing audio segments for Deepgram transcription...',
      });

      const segments = await prepareAudioSegmentsForTranscription(
        params.audioBlob,
        params.durationSeconds
      );
      totalSteps = segments.length + 1;

      await client
        .from('recordings')
        .update({ segment_count: segments.length })
        .eq('id', recording.id);

      const segmentTexts: string[] = [];

      for (let i = 0; i < segments.length; i++) {
        const seg = segments[i];
        params.onProgress?.({
          completedSegments: i,
          totalSegments: totalSteps,
          currentStepLabel: `Transcribing segment ${i + 1} of ${segments.length} with Deepgram Nova-3...`,
        });

        const res: DeepgramTranscriptionResponse =
          await invokeEdgeFunction<DeepgramTranscriptionResponse>('transcribe-audio', {
          recordingId: recording.id,
          transcriptId,
          title: cleanTitle,
          courseName: params.courseName?.trim() || undefined,
          keyterms: resolvedKeyterms.length > 0 ? resolvedKeyterms : undefined,
          language: params.language,
          segmentIndex: seg.segmentIndex,
          startSeconds: seg.startSeconds,
          endSeconds: seg.endSeconds,
          mimeType: seg.mimeType,
          audioBase64: seg.base64,
        });

        if (res.transcriptId) {
          transcriptId = res.transcriptId;
        }
        modelUsed = res.modelUsed || 'nova-3';
        if (res.detectedLanguage && !detectedLanguage) {
          detectedLanguage = res.detectedLanguage;
        }
        if (Array.isArray(res.words)) {
          for (const w of res.words) {
            if (typeof w.confidence === 'number' && w.confidence < 0.78 && w.word) {
              lowConfidenceWordSet.add(w.word);
            }
          }
        }
        if (res.text && !res.noSpeechDetected) {
          segmentTexts.push(res.text.trim());
        }
      }

      combinedRawText = segmentTexts.join('\n\n').trim();
    }

    if (!combinedRawText) {
      throw new Error(
        'No audible speech was detected in this audio. Check your microphone input level or audio file volume and try again.'
      );
    }
    const wordCount = combinedRawText.split(/\s+/).length;

    let finalTranscript: Transcript | null = null;
    if (transcriptId) {
      const { data: updatedTx, error: txErr } = await client
        .from('transcripts')
        .update({
          raw_text: combinedRawText,
          word_count: wordCount,
          transcription_model: modelUsed,
          ...(detectedLanguage ? { language: detectedLanguage } : {}),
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
          language:
            params.language === 'auto' ? detectedLanguage || 'en' : params.language,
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

    // 4. Optional automatic intelligent correction via Gemini
    if (params.autoCorrect && combinedRawText) {
      params.onProgress?.({
        completedSegments: totalSteps - 1,
        totalSegments: totalSteps,
        currentStepLabel: 'Proofreading grammar & terminology with Gemini...',
      });

      try {
        const correction = await correctTranscriptWithGemini({
          transcriptId: finalTranscript.id,
          transcriptText: combinedRawText,
          courseName: params.courseName?.trim() || undefined,
          customVocabulary: resolvedKeyterms.length > 0 ? resolvedKeyterms : undefined,
          lowConfidenceWords:
            lowConfidenceWordSet.size > 0
              ? Array.from(lowConfidenceWordSet).slice(0, 60)
              : undefined,
        });
        finalTranscript = {
          ...finalTranscript,
          corrected_text: correction.correctedText,
          intelligence_model: correction.modelUsed,
          is_corrected: true,
          uncertain_spans: correction.uncertainSpans ?? [],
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
      completedSegments: totalSteps,
      totalSegments: totalSteps,
      currentStepLabel: 'Transcription complete.',
    });

    return { recording, transcript: finalTranscript };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Transcription failed.';
    if (recording) {
      await client
        .from('recordings')
        .update({ status: 'failed', error_message: message })
        .eq('id', recording.id);
    }
    throw err;
  } finally {
    inFlightTranscriptions.delete(requestKey);
  }
}

export async function createLiveRecordingRecord(params: {
  userId: string;
  title: string;
  courseName?: string;
  mimeType: string;
}): Promise<Recording> {
  const client = getSupabaseClient();
  const cleanTitle = params.title.trim() || `Live Lecture ${new Date().toLocaleDateString()}`;
  const { data, error } = await client
    .from('recordings')
    .insert({
      user_id: params.userId,
      title: cleanTitle,
      course_name: params.courseName?.trim() || null,
      duration_seconds: 0,
      file_size_bytes: 0,
      mime_type: (params.mimeType || 'audio/webm').split(';')[0],
      source_type: 'microphone',
      status: 'recording',
      segment_count: 0,
    })
    .select('*')
    .single();

  if (error || !data) {
    throw new Error(error?.message ?? 'Failed to initialize live recording session.');
  }

  return data as Recording;
}

export async function transcribeLiveWavChunk(params: {
  recordingId: string;
  transcriptId: string | null;
  title: string;
  courseName?: string;
  keyterms?: string[];
  language: string;
  segmentIndex: number;
  startSeconds: number;
  endSeconds: number;
  wavBlob: Blob;
}): Promise<{
  transcriptId: string | null;
  text: string;
  noSpeechDetected: boolean;
  modelUsed: string;
}> {
  const audioBase64 = await blobToBase64(params.wavBlob);
  return invokeEdgeFunction<{
    transcriptId: string | null;
    segmentIndex: number;
    text: string;
    noSpeechDetected?: boolean;
    modelUsed: string;
  }>('transcribe-audio', {
    recordingId: params.recordingId,
    transcriptId: params.transcriptId,
    title: params.title.trim() || 'Live Lecture',
    courseName: params.courseName?.trim() || undefined,
    keyterms: params.keyterms && params.keyterms.length > 0 ? params.keyterms : undefined,
    language: params.language,
    segmentIndex: params.segmentIndex,
    startSeconds: params.startSeconds,
    endSeconds: params.endSeconds,
    mimeType: 'audio/wav',
    audioBase64,
    isLiveChunk: true,
  }).then((res) => ({
    transcriptId: res.transcriptId,
    text: res.text?.trim() ?? '',
    noSpeechDetected: Boolean(res.noSpeechDetected || !res.text?.trim()),
    modelUsed: res.modelUsed,
  }));
}

export async function finalizeLiveRecording(params: {
  userId: string;
  recordingId: string;
  transcriptId: string | null;
  title: string;
  courseName?: string;
  keyterms?: string[];
  audioBlob: Blob;
  durationSeconds: number;
  language: string;
  fileName: string;
  combinedRawText: string;
  segmentCount: number;
  modelUsed: string;
  autoCorrect: boolean;
  onProgress?: (progress: TranscriptionProgress) => void;
}): Promise<{ recording: Recording; transcript: Transcript }> {
  const client = getSupabaseClient();
  const cleanTitle = params.title.trim() || `Lecture Recording ${new Date().toLocaleDateString()}`;
  const cleanText = params.combinedRawText.trim();

  if (!cleanText) {
    throw new Error('No live transcript text was captured yet.');
  }

  params.onProgress?.({
    completedSegments: params.segmentCount,
    totalSegments: params.segmentCount + 1,
    currentStepLabel: 'Uploading recording securely to storage...',
  });

  let storagePath: string | null = null;
  const targetPath = `${params.userId}/${params.recordingId}/${params.fileName}`;
  const { error: uploadError } = await client.storage
    .from('lecture-audio')
    .upload(targetPath, params.audioBlob, {
      contentType: (params.audioBlob.type || 'audio/webm').split(';')[0],
      upsert: true,
    });
  if (!uploadError) {
    storagePath = targetPath;
  }

  const wordCount = cleanText.split(/\s+/).length;
  let finalTranscript: Transcript | null = null;

  if (params.transcriptId) {
    const { data, error } = await client
      .from('transcripts')
      .update({
        title: cleanTitle,
        raw_text: cleanText,
        word_count: wordCount,
        transcription_model: params.modelUsed,
      })
      .eq('id', params.transcriptId)
      .select('*')
      .single();

    if (error || !data) throw new Error(error?.message ?? 'Failed to finalize transcript.');
    finalTranscript = data as Transcript;
  } else {
    const { data, error } = await client
      .from('transcripts')
      .insert({
        recording_id: params.recordingId,
        user_id: params.userId,
        title: cleanTitle,
        language: params.language === 'auto' ? 'en' : params.language,
        transcription_model: params.modelUsed,
        raw_text: cleanText,
        word_count: wordCount,
      })
      .select('*')
      .single();

    if (error || !data) throw new Error(error?.message ?? 'Failed to save transcript.');
    finalTranscript = data as Transcript;
  }

  if (params.autoCorrect && cleanText) {
    params.onProgress?.({
      completedSegments: params.segmentCount,
      totalSegments: params.segmentCount + 1,
      currentStepLabel: 'Applying intelligent grammar & terminology correction...',
    });

    try {
      const resolvedKeyterms = await resolveVocabularyTerms(
        params.userId,
        params.courseName,
        params.keyterms
      );
      const correction = await correctTranscriptWithGemini({
        transcriptId: finalTranscript.id,
        transcriptText: cleanText,
        courseName: params.courseName?.trim() || undefined,
        customVocabulary: resolvedKeyterms.length > 0 ? resolvedKeyterms : undefined,
      });
      finalTranscript = {
        ...finalTranscript,
        corrected_text: correction.correctedText,
        intelligence_model: correction.modelUsed,
        is_corrected: true,
        uncertain_spans: correction.uncertainSpans ?? [],
      };
    } catch {
      // Preserve live raw transcript if optional auto-correction fails
    }
  }

  const { data: recData, error: recErr } = await client
    .from('recordings')
    .update({
      title: cleanTitle,
      course_name: params.courseName?.trim() || null,
      duration_seconds: Math.max(1, Math.round(params.durationSeconds)),
      file_size_bytes: params.audioBlob.size,
      storage_path: storagePath,
      segment_count: params.segmentCount,
      status: 'completed',
      error_message: null,
    })
    .eq('id', params.recordingId)
    .select('*')
    .single();

  if (recErr || !recData) {
    throw new Error(recErr?.message ?? 'Failed to update recording metadata.');
  }

  params.onProgress?.({
    completedSegments: params.segmentCount + 1,
    totalSegments: params.segmentCount + 1,
    currentStepLabel: 'Saved and complete.',
  });

  return { recording: recData as Recording, transcript: finalTranscript };
}

export async function correctTranscriptWithGemini(params: {
  transcriptId?: string;
  transcriptText: string;
  courseName?: string;
  customVocabulary?: string[];
  lowConfidenceWords?: string[];
}): Promise<CorrectionResult> {
  return invokeEdgeFunction<CorrectionResult>('gemini-intelligence', {
    action: 'correct_transcript',
    transcriptId: params.transcriptId,
    transcriptText: params.transcriptText,
    courseName: params.courseName,
    customVocabulary: params.customVocabulary,
    lowConfidenceWords: params.lowConfidenceWords,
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
  deepgramApiKeyConfigured: boolean;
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
