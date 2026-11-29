import 'jsr:@supabase/functions-js/edge-runtime.d.ts';
import { requireAuthenticatedUser } from '../_shared/auth.ts';
import { corsHeaders, errorResponse, jsonResponse } from '../_shared/cors.ts';
import {
  callGeminiGenerateContent,
  GeminiApiError,
  getGeminiSecretConfig,
} from '../_shared/gemini.ts';

interface TranscribeSegmentRequest {
  recordingId?: string;
  transcriptId?: string;
  title?: string;
  language?: string;
  segmentIndex?: number;
  startSeconds?: number;
  endSeconds?: number;
  mimeType: string;
  audioBase64: string;
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  if (req.method !== 'POST') {
    return errorResponse('Method not allowed. Use POST.', 405, 'METHOD_NOT_ALLOWED');
  }

  const auth = await requireAuthenticatedUser(req);
  if ('error' in auth) {
    return errorResponse(auth.error, auth.status, 'UNAUTHORIZED');
  }

  let body: TranscribeSegmentRequest;
  try {
    body = await req.json();
  } catch {
    return errorResponse('Invalid JSON request body.', 400, 'INVALID_JSON');
  }

  const {
    recordingId,
    transcriptId,
    title = 'Untitled Lecture',
    language = 'auto',
    segmentIndex = 0,
    startSeconds = 0,
    endSeconds = 0,
    mimeType,
    audioBase64,
  } = body;

  if (!audioBase64 || typeof audioBase64 !== 'string') {
    return errorResponse('Missing audioBase64 payload.', 400, 'MISSING_AUDIO');
  }

  if (!mimeType || !mimeType.startsWith('audio/')) {
    return errorResponse(
      'Invalid or unsupported audio MIME type. Expected an audio/* MIME type.',
      400,
      'INVALID_MIME_TYPE'
    );
  }

  // Enforce a safe per-segment base64 size ceiling (~20 MB raw / ~27 MB base64) for Edge Runtime memory safety
  if (audioBase64.length > 28 * 1024 * 1024) {
    return errorResponse(
      'Audio segment exceeds Edge Function size limit. Split long recordings into smaller segments before transcribing.',
      413,
      'PAYLOAD_TOO_LARGE'
    );
  }

  try {
    const config = getGeminiSecretConfig();

    const languageInstruction =
      language && language !== 'auto'
        ? `Primary spoken language hint: ${language}.`
        : 'Detect the spoken language automatically.';

    const prompt = [
      'Transcribe the spoken lecture audio verbatim and accurately.',
      languageInstruction,
      'Include proper punctuation and natural paragraph breaks.',
      'If multiple speakers are clearly audible, prefix speaker changes (e.g., "Speaker 1:", "Speaker 2:").',
      'If timestamps are helpful across longer passages, place [MM:SS] markers at major topic shifts.',
      'Do not summarize, omit sentences, or invent words that were not spoken.',
      'Return only the transcript text.',
    ].join(' ');

    const result = await callGeminiGenerateContent({
      model: config.transcriptionModel,
      apiKey: config.apiKey,
      parts: [
        {
          inlineData: {
            mimeType,
            data: audioBase64,
          },
        },
        { text: prompt },
      ],
    });

    let activeTranscriptId = transcriptId ?? null;

    if (recordingId) {
      // Ensure the user owns the recording (also enforced by RLS)
      const { data: rec, error: recError } = await auth.supabase
        .from('recordings')
        .select('id, user_id')
        .eq('id', recordingId)
        .single();

      if (recError || !rec) {
        return errorResponse('Recording not found or access denied.', 404, 'RECORDING_NOT_FOUND');
      }

      if (!activeTranscriptId) {
        const { data: existingTranscript } = await auth.supabase
          .from('transcripts')
          .select('id')
          .eq('recording_id', recordingId)
          .maybeSingle();

        if (existingTranscript?.id) {
          activeTranscriptId = existingTranscript.id;
        } else {
          const { data: createdTranscript, error: createError } = await auth.supabase
            .from('transcripts')
            .insert({
              recording_id: recordingId,
              user_id: auth.user.id,
              title,
              language: language === 'auto' ? 'en' : language,
              transcription_model: result.model,
              raw_text: '',
              word_count: 0,
            })
            .select('id')
            .single();

          if (createError || !createdTranscript) {
            return errorResponse(
              'Failed to create transcript record in database.',
              500,
              'DB_INSERT_ERROR',
              createError?.message
            );
          }

          activeTranscriptId = createdTranscript.id;
        }
      }

      if (activeTranscriptId) {
        await auth.supabase.from('transcript_segments').upsert(
          {
            transcript_id: activeTranscriptId,
            recording_id: recordingId,
            user_id: auth.user.id,
            segment_index: segmentIndex,
            start_seconds: startSeconds,
            end_seconds: endSeconds,
            original_text: result.text,
            processing_status: 'completed',
          },
          { onConflict: 'recording_id,segment_index' }
        );
      }
    }

    return jsonResponse({
      transcriptId: activeTranscriptId,
      segmentIndex,
      text: result.text,
      modelUsed: result.model,
    });
  } catch (err) {
    if (err instanceof GeminiApiError) {
      return errorResponse(err.message, err.status, err.code);
    }
    const message = err instanceof Error ? err.message : 'Unexpected transcription failure.';
    return errorResponse(message, 500, 'TRANSCRIPTION_FAILED');
  }
});
