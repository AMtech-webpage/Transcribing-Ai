import 'jsr:@supabase/functions-js/edge-runtime.d.ts';
import {
  createClient,
  type SupabaseClient,
  type User,
} from 'https://esm.sh/@supabase/supabase-js@2.49.1';

const corsHeaders: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...corsHeaders,
      'Content-Type': 'application/json',
    },
  });
}

function errorResponse(
  message: string,
  status = 400,
  code = 'BAD_REQUEST',
  details?: string
): Response {
  return jsonResponse(
    {
      error: message,
      code,
      ...(details ? { details } : {}),
    },
    status
  );
}

interface AuthenticatedContext {
  user: User;
  supabase: SupabaseClient;
}

async function requireAuthenticatedUser(
  req: Request
): Promise<AuthenticatedContext | { error: string; status: number }> {
  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const supabasePublicKey =
    Deno.env.get('SUPABASE_PUBLISHABLE_KEY') ?? Deno.env.get('SUPABASE_ANON_KEY');

  if (!supabaseUrl || !supabasePublicKey) {
    return {
      error: 'Supabase Edge Function runtime environment variables are not configured.',
      status: 500,
    };
  }

  const authHeader = req.headers.get('Authorization');
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return {
      error: 'Authentication required. Please sign in to continue.',
      status: 401,
    };
  }

  const supabase = createClient(supabaseUrl, supabasePublicKey, {
    global: {
      headers: {
        Authorization: authHeader,
      },
    },
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });

  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error || !user) {
    return {
      error: 'Your session has expired or is invalid. Please sign in again.',
      status: 401,
    };
  }

  return { user, supabase };
}

class DeepgramApiError extends Error {
  status: number;
  code: string;

  constructor(message: string, status: number, code: string) {
    super(message);
    this.name = 'DeepgramApiError';
    this.status = status;
    this.code = code;
  }
}

function getDeepgramConfig(): { apiKey: string; model: string } {
  const apiKey = Deno.env.get('DEEPGRAM_API_KEY')?.trim() ?? '';
  const model = Deno.env.get('DEEPGRAM_TRANSCRIPTION_MODEL')?.trim() || 'nova-3';

  if (!apiKey) {
    throw new DeepgramApiError(
      'DEEPGRAM_API_KEY is not configured in Supabase Edge Function secrets.',
      500,
      'MISSING_DEEPGRAM_API_KEY'
    );
  }

  return { apiKey, model };
}

function decodeBase64ToBytes(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

interface DeepgramWord {
  word: string;
  punctuated_word?: string;
  start: number;
  end: number;
  confidence?: number;
  speaker?: number;
}

interface DeepgramParagraphSentence {
  text: string;
  start: number;
  end: number;
}

interface DeepgramParagraphBlock {
  sentences?: DeepgramParagraphSentence[];
  num_words?: number;
  start: number;
  end: number;
  speaker?: number;
}

interface DeepgramUtterance {
  speaker?: number;
  start: number;
  end: number;
  transcript: string;
}

interface DeepgramResponse {
  metadata?: {
    request_id?: string;
    duration?: number;
    channels?: number;
  };
  results?: {
    channels?: Array<{
      detected_language?: string;
      alternatives?: Array<{
        transcript?: string;
        confidence?: number;
        words?: DeepgramWord[];
        paragraphs?: {
          transcript?: string;
          paragraphs?: DeepgramParagraphBlock[];
        };
      }>;
    }>;
    utterances?: DeepgramUtterance[];
  };
}

const LOW_CONFIDENCE_THRESHOLD = 0.78;

interface FormattedWordTiming {
  word: string;
  start: number;
  end: number;
  confidence?: number;
  speaker?: number;
}

function sanitizeKeyterms(rawTerms: unknown): string[] {
  if (!Array.isArray(rawTerms)) return [];
  const seen = new Set<string>();
  const result: string[] = [];
  let approxTokens = 0;

  for (const item of rawTerms) {
    if (typeof item !== 'string') continue;
    // Strip legacy weight syntax (:0.5) and collapse whitespace
    const cleaned = item.replace(/:[0-9.]+$/, '').replace(/\s+/g, ' ').trim();
    if (!cleaned || cleaned.length > 80) continue;

    const dedupeKey = cleaned.toLowerCase();
    if (seen.has(dedupeKey)) continue;

    const estimatedTokens = Math.max(1, cleaned.split(' ').length + 1);
    if (result.length >= 100 || approxTokens + estimatedTokens > 450) {
      break;
    }

    seen.add(dedupeKey);
    result.push(cleaned);
    approxTokens += estimatedTokens;
  }

  return result;
}

function formatTranscriptFromDeepgram(
  data: DeepgramResponse,
  timeOffsetSeconds = 0
): {
  text: string;
  detectedLanguage: string | null;
  durationSeconds: number;
  confidence: number | null;
  requestId: string | null;
  words: FormattedWordTiming[];
  paragraphs: Array<{
    speaker: string | null;
    startSeconds: number;
    endSeconds: number;
    text: string;
    words: FormattedWordTiming[];
    hasLowConfidence: boolean;
  }>;
} {
  const channel = data.results?.channels?.[0];
  const alt = channel?.alternatives?.[0];
  const rawParagraphs = alt?.paragraphs?.paragraphs ?? [];
  const rawWords = alt?.words ?? [];

  const words: FormattedWordTiming[] = rawWords.map((w) => ({
    word: w.punctuated_word || w.word,
    start: Number((w.start + timeOffsetSeconds).toFixed(3)),
    end: Number((w.end + timeOffsetSeconds).toFixed(3)),
    ...(typeof w.confidence === 'number' ? { confidence: Number(w.confidence.toFixed(3)) } : {}),
    ...(typeof w.speaker === 'number' ? { speaker: w.speaker } : {}),
  }));

  const uniqueSpeakers = new Set<number>();
  for (const p of rawParagraphs) {
    if (typeof p.speaker === 'number') uniqueSpeakers.add(p.speaker);
  }
  if (uniqueSpeakers.size === 0) {
    for (const w of rawWords) {
      if (typeof w.speaker === 'number') uniqueSpeakers.add(w.speaker);
    }
  }
  const hasMultipleSpeakers = uniqueSpeakers.size > 1;

  const formattedParagraphs: Array<{
    speaker: string | null;
    startSeconds: number;
    endSeconds: number;
    text: string;
    words: FormattedWordTiming[];
    hasLowConfidence: boolean;
  }> = [];

  if (rawParagraphs.length > 0) {
    let lastSpeaker: number | null = null;

    for (const para of rawParagraphs) {
      const sentenceText = (para.sentences ?? [])
        .map((s) => s.text.trim())
        .filter(Boolean)
        .join(' ')
        .trim();
      if (!sentenceText) continue;

      const speakerNum = typeof para.speaker === 'number' ? para.speaker : null;
      const speakerLabel =
        speakerNum !== null ? `Speaker ${speakerNum + 1}` : null;

      let blockText = sentenceText;
      if (hasMultipleSpeakers && speakerNum !== null && speakerNum !== lastSpeaker) {
        blockText = `Speaker ${speakerNum + 1}: ${sentenceText}`;
        lastSpeaker = speakerNum;
      }

      const startSec = Number((para.start + timeOffsetSeconds).toFixed(2));
      const endSec = Number((para.end + timeOffsetSeconds).toFixed(2));
      const paraWords = words.filter(
        (w) => w.start >= startSec - 0.05 && w.end <= endSec + 0.05
      );
      const hasLowConfidence = paraWords.some(
        (w) => typeof w.confidence === 'number' && w.confidence < LOW_CONFIDENCE_THRESHOLD
      );

      formattedParagraphs.push({
        speaker: speakerLabel,
        startSeconds: startSec,
        endSeconds: endSec,
        text: blockText,
        words: paraWords,
        hasLowConfidence,
      });
    }
  }

  const combinedText =
    formattedParagraphs.length > 0
      ? formattedParagraphs.map((p) => p.text).join('\n\n').trim()
      : (alt?.paragraphs?.transcript || alt?.transcript || '').trim();

  return {
    text: combinedText,
    detectedLanguage: channel?.detected_language ?? null,
    durationSeconds: Number((data.metadata?.duration ?? 0).toFixed(2)),
    confidence: typeof alt?.confidence === 'number' ? Number(alt.confidence.toFixed(3)) : null,
    requestId: data.metadata?.request_id ?? null,
    words,
    paragraphs: formattedParagraphs,
  };
}

async function callDeepgramPrerecorded(options: {
  apiKey: string;
  model: string;
  language: string;
  keyterms?: string[];
  audioUrl?: string;
  audioBytes?: Uint8Array;
  mimeType?: string;
}): Promise<DeepgramResponse> {
  const params = new URLSearchParams({
    model: options.model,
    smart_format: 'true',
    punctuate: 'true',
    paragraphs: 'true',
    diarize: 'true',
    utterances: 'true',
  });

  if (options.language && options.language !== 'auto') {
    params.set('language', options.language);
  } else {
    params.set('detect_language', 'true');
  }

  for (const term of options.keyterms ?? []) {
    params.append('keyterm', term);
  }

  const endpoint = `https://api.deepgram.com/v1/listen?${params.toString()}`;

  const headers: Record<string, string> = {
    Authorization: `Token ${options.apiKey}`,
  };

  let body: BodyInit;
  if (options.audioUrl) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify({ url: options.audioUrl });
  } else if (options.audioBytes && options.mimeType) {
    headers['Content-Type'] = options.mimeType;
    body = options.audioBytes as unknown as BodyInit;
  } else {
    throw new DeepgramApiError('Missing audio input for Deepgram.', 400, 'MISSING_AUDIO');
  }

  const res = await fetch(endpoint, {
    method: 'POST',
    headers,
    body,
  });

  if (!res.ok) {
    let upstreamMessage = `Deepgram API returned HTTP ${res.status}.`;
    try {
      const errJson = await res.json();
      if (errJson?.err_msg) upstreamMessage = errJson.err_msg;
      else if (errJson?.message) upstreamMessage = errJson.message;
      else if (errJson?.error) upstreamMessage = String(errJson.error);
    } catch {
      // Ignore JSON parse errors on error body
    }

    if (res.status === 401 || res.status === 403) {
      throw new DeepgramApiError(
        'Deepgram authentication failed. Verify DEEPGRAM_API_KEY in Supabase Edge Function secrets.',
        403,
        'INVALID_DEEPGRAM_CREDENTIALS'
      );
    }

    if (res.status === 429) {
      throw new DeepgramApiError(
        'Deepgram API rate limit or concurrency limit reached. Please wait a moment and try again.',
        429,
        'RATE_LIMIT_EXCEEDED'
      );
    }

    if (res.status === 400 || res.status === 415) {
      throw new DeepgramApiError(
        `Deepgram could not process this audio format: ${upstreamMessage}`,
        400,
        'UNSUPPORTED_AUDIO_FORMAT'
      );
    }

    throw new DeepgramApiError(
      upstreamMessage,
      res.status >= 500 ? 502 : res.status,
      'DEEPGRAM_ERROR'
    );
  }

  return (await res.json()) as DeepgramResponse;
}

interface TranscribeRequest {
  recordingId?: string;
  transcriptId?: string | null;
  title?: string;
  courseName?: string;
  language?: string;
  keyterms?: string[];
  segmentIndex?: number;
  startSeconds?: number;
  endSeconds?: number;
  storagePath?: string;
  mimeType?: string;
  audioBase64?: string;
  isLiveChunk?: boolean;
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

  let body: TranscribeRequest;
  try {
    body = await req.json();
  } catch {
    return errorResponse('Invalid JSON request body.', 400, 'INVALID_JSON');
  }

  const {
    recordingId,
    transcriptId,
    title = 'Untitled Lecture',
    courseName,
    language = 'auto',
    keyterms: rawKeyterms = [],
    segmentIndex = 0,
    startSeconds = 0,
    storagePath,
    mimeType,
    audioBase64,
    isLiveChunk = false,
  } = body;

  if (!storagePath && (!audioBase64 || typeof audioBase64 !== 'string')) {
    return errorResponse(
      'Provide either storagePath or audioBase64 to transcribe.',
      400,
      'MISSING_AUDIO'
    );
  }

  const normalizedMimeType = mimeType?.split(';')[0]?.trim().toLowerCase() ?? 'audio/webm';
  if (!storagePath && !normalizedMimeType.startsWith('audio/') && !normalizedMimeType.startsWith('video/')) {
    return errorResponse(
      'Invalid or unsupported audio MIME type. Expected an audio/* MIME type.',
      400,
      'INVALID_MIME_TYPE'
    );
  }

  if (audioBase64 && audioBase64.length > 28 * 1024 * 1024) {
    return errorResponse(
      'Inline audio segment exceeds Edge Function size limit. Upload large recordings to storage first.',
      413,
      'PAYLOAD_TOO_LARGE'
    );
  }

  try {
    const config = getDeepgramConfig();

    // Prevent duplicate transcription if a full-recording request was already completed
    if (recordingId && !isLiveChunk && storagePath) {
      const { data: existingTx } = await auth.supabase
        .from('transcripts')
        .select('id, raw_text, transcription_model, language')
        .eq('recording_id', recordingId)
        .maybeSingle();

      if (existingTx?.raw_text?.trim()) {
        return jsonResponse({
          transcriptId: existingTx.id,
          segmentIndex: 0,
          text: existingTx.raw_text,
          noSpeechDetected: false,
          modelUsed: existingTx.transcription_model || config.model,
          detectedLanguage: existingTx.language,
          deduplicated: true,
        });
      }
    }

    let deepgramPayload: {
      audioUrl?: string;
      audioBytes?: Uint8Array;
      mimeType?: string;
    };

    if (storagePath) {
      // Ensure user owns the storage object path (first folder segment is auth.user.id)
      if (!storagePath.startsWith(`${auth.user.id}/`)) {
        return errorResponse('Access denied for requested audio file.', 403, 'FORBIDDEN_STORAGE_PATH');
      }

      const { data: signed, error: signError } = await auth.supabase.storage
        .from('lecture-audio')
        .createSignedUrl(storagePath, 180);

      if (signError || !signed?.signedUrl) {
        return errorResponse(
          'Unable to create secure audio access link for transcription.',
          500,
          'SIGNED_URL_ERROR',
          signError?.message
        );
      }

      deepgramPayload = { audioUrl: signed.signedUrl };
    } else {
      deepgramPayload = {
        audioBytes: decodeBase64ToBytes(audioBase64!),
        mimeType: normalizedMimeType,
      };
    }

    // Merge request keyterms with any saved course vocabulary for this user
    const mergedTermsInput: unknown[] = Array.isArray(rawKeyterms) ? [...rawKeyterms] : [];
    const normalizedCourseKey = courseName?.trim().toLowerCase() ?? '';
    if (normalizedCourseKey) {
      const { data: courseVocab } = await auth.supabase
        .from('course_vocabularies')
        .select('course_name, lecturer_names, terms')
        .eq('user_id', auth.user.id)
        .eq('course_name_key', normalizedCourseKey)
        .maybeSingle();

      if (courseVocab) {
        if (courseVocab.course_name) mergedTermsInput.push(courseVocab.course_name);
        if (Array.isArray(courseVocab.lecturer_names)) {
          mergedTermsInput.push(...courseVocab.lecturer_names);
        }
        if (Array.isArray(courseVocab.terms)) {
          mergedTermsInput.push(...courseVocab.terms);
        }
      }
    }
    const sanitizedKeyterms = sanitizeKeyterms(mergedTermsInput);

    const dgRaw = await callDeepgramPrerecorded({
      apiKey: config.apiKey,
      model: config.model,
      language,
      keyterms: sanitizedKeyterms,
      ...deepgramPayload,
    });

    const formatted = formatTranscriptFromDeepgram(dgRaw, startSeconds);
    const noSpeechDetected = !formatted.text;

    let activeTranscriptId = transcriptId ?? null;

    if (recordingId && !noSpeechDetected) {
      const { data: rec, error: recError } = await auth.supabase
        .from('recordings')
        .select('id, user_id')
        .eq('id', recordingId)
        .single();

      if (recError || !rec) {
        return errorResponse('Recording not found or access denied.', 404, 'RECORDING_NOT_FOUND');
      }

      const resolvedLanguage =
        language === 'auto'
          ? formatted.detectedLanguage || 'en'
          : language;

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
              language: resolvedLanguage,
              transcription_model: config.model,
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
        // Persist speaker-labeled paragraph segments with word-level confidence & timings
        if (storagePath && formatted.paragraphs.length > 0) {
          const segmentRows = formatted.paragraphs.map((p, idx) => ({
            transcript_id: activeTranscriptId,
            recording_id: recordingId,
            user_id: auth.user.id,
            segment_index: idx,
            start_seconds: p.startSeconds,
            end_seconds: p.endSeconds,
            speaker_label: p.speaker,
            original_text: p.text,
            confidence_flag: p.hasLowConfidence ? 'uncertain' : 'high',
            word_timings: p.words,
            processing_status: 'completed',
          }));

          const { error: segError } = await auth.supabase
            .from('transcript_segments')
            .upsert(segmentRows, { onConflict: 'recording_id,segment_index' });

          if (segError) {
            return errorResponse(
              'Transcription succeeded, but saving transcript segments failed.',
              500,
              'DB_SEGMENT_SAVE_ERROR',
              segError.message
            );
          }
        } else {
          const fallbackSpeaker = formatted.paragraphs[0]?.speaker ?? null;
          const hasLowConfidence = formatted.words.some(
            (w) => typeof w.confidence === 'number' && w.confidence < LOW_CONFIDENCE_THRESHOLD
          );
          const { error: segError } = await auth.supabase.from('transcript_segments').upsert(
            {
              transcript_id: activeTranscriptId,
              recording_id: recordingId,
              user_id: auth.user.id,
              segment_index: segmentIndex,
              start_seconds: startSeconds,
              end_seconds: formatted.durationSeconds
                ? Number((startSeconds + formatted.durationSeconds).toFixed(2))
                : startSeconds,
              speaker_label: fallbackSpeaker,
              original_text: formatted.text,
              confidence_flag: hasLowConfidence ? 'uncertain' : 'high',
              word_timings: formatted.words,
              processing_status: 'completed',
            },
            { onConflict: 'recording_id,segment_index' }
          );

          if (segError) {
            return errorResponse(
              'Transcription succeeded, but saving the segment failed.',
              500,
              'DB_SEGMENT_SAVE_ERROR',
              segError.message
            );
          }
        }
      }
    }

    const lowConfidenceWordsCount = formatted.words.filter(
      (w) => typeof w.confidence === 'number' && w.confidence < LOW_CONFIDENCE_THRESHOLD
    ).length;

    return jsonResponse({
      transcriptId: activeTranscriptId,
      segmentIndex,
      text: formatted.text,
      noSpeechDetected,
      modelUsed: config.model,
      detectedLanguage: formatted.detectedLanguage,
      durationSeconds: formatted.durationSeconds,
      confidence: formatted.confidence,
      requestId: formatted.requestId,
      words: formatted.words,
      paragraphsCount: formatted.paragraphs.length,
      lowConfidenceWordsCount,
      keytermsAppliedCount: sanitizedKeyterms.length,
    });
  } catch (err) {
    if (err instanceof DeepgramApiError) {
      return errorResponse(err.message, err.status, err.code);
    }
    const message = err instanceof Error ? err.message : 'Unexpected transcription failure.';
    return errorResponse(message, 500, 'TRANSCRIPTION_FAILED');
  }
});
