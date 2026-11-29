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

class GeminiApiError extends Error {
  status: number;
  code: string;

  constructor(message: string, status: number, code: string) {
    super(message);
    this.name = 'GeminiApiError';
    this.status = status;
    this.code = code;
  }
}

function getGeminiTranscriptionConfig(): { apiKey: string; transcriptionModel: string } {
  const apiKey = Deno.env.get('GEMINI_API_KEY')?.trim() ?? '';
  const transcriptionModel =
    Deno.env.get('GEMINI_TRANSCRIPTION_MODEL')?.trim() || 'gemini-3.5-transcribe';

  if (!apiKey) {
    throw new GeminiApiError(
      'GEMINI_API_KEY is not configured in Supabase Edge Function secrets.',
      500,
      'MISSING_GEMINI_API_KEY'
    );
  }

  return { apiKey, transcriptionModel };
}

interface GeminiPart {
  text?: string;
  inlineData?: {
    mimeType: string;
    data: string;
  };
}

async function callGeminiAudioTranscription(options: {
  model: string;
  apiKey: string;
  parts: GeminiPart[];
}): Promise<{ text: string; model: string; noSpeechDetected: boolean }> {
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    options.model
  )}:generateContent`;

  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': options.apiKey,
    },
    body: JSON.stringify({
      contents: [
        {
          role: 'user',
          parts: options.parts,
        },
      ],
    }),
  });

  if (!res.ok) {
    let upstreamMessage = `Gemini API returned HTTP ${res.status}.`;
    try {
      const errJson = await res.json();
      if (errJson?.error?.message) {
        upstreamMessage = errJson.error.message;
      }
    } catch {
      // Ignore JSON parse error
    }

    if (res.status === 429) {
      throw new GeminiApiError(
        'Gemini API quota or rate limit exceeded. Please wait a moment and try again.',
        429,
        'RATE_LIMIT_EXCEEDED'
      );
    }

    if (res.status === 404) {
      throw new GeminiApiError(
        `Configured Gemini model "${options.model}" is unavailable or unsupported. Check GEMINI_TRANSCRIPTION_MODEL in Supabase secrets.`,
        404,
        'UNSUPPORTED_MODEL'
      );
    }

    if (res.status === 401 || res.status === 403) {
      throw new GeminiApiError(
        'Gemini API authentication failed. Verify GEMINI_API_KEY in Supabase Edge Function secrets.',
        403,
        'INVALID_GEMINI_CREDENTIALS'
      );
    }

    throw new GeminiApiError(upstreamMessage, res.status >= 500 ? 502 : res.status, 'GEMINI_ERROR');
  }

  const data = await res.json();
  const candidate = data?.candidates?.[0];
  const textParts: string[] = (candidate?.content?.parts ?? [])
    .map((p: { text?: string }) => p.text ?? '')
    .filter(Boolean);

  const text = textParts.join('\n').trim();
  if (!text) {
    const finishReason = candidate?.finishReason as string | undefined;
    // When audio contains silence or no recognizable speech, Gemini completes normally with STOP and empty text.
    if (!finishReason || finishReason === 'STOP') {
      return { text: '', model: options.model, noSpeechDetected: true };
    }
    throw new GeminiApiError(
      `Gemini transcription stopped before returning text (reason: ${finishReason}).`,
      502,
      'EMPTY_GEMINI_RESPONSE'
    );
  }

  return { text, model: options.model, noSpeechDetected: false };
}

interface TranscribeSegmentRequest {
  recordingId?: string;
  transcriptId?: string | null;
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

  const normalizedMimeType = mimeType?.split(';')[0]?.trim().toLowerCase() ?? '';
  if (!normalizedMimeType.startsWith('audio/')) {
    return errorResponse(
      'Invalid or unsupported audio MIME type. Expected an audio/* MIME type.',
      400,
      'INVALID_MIME_TYPE'
    );
  }

  if (audioBase64.length > 28 * 1024 * 1024) {
    return errorResponse(
      'Audio segment exceeds Edge Function size limit. Split long recordings into smaller segments before transcribing.',
      413,
      'PAYLOAD_TOO_LARGE'
    );
  }

  try {
    const config = getGeminiTranscriptionConfig();

    const languageInstruction =
      language && language !== 'auto'
        ? `Primary language hint: ${language}.`
        : 'Detect the spoken language automatically.';

    const prompt = [
      'Transcribe all spoken words in this audio accurately with natural punctuation.',
      languageInstruction,
      'If multiple speakers are clearly audible, label speaker changes (e.g., "Speaker 1:", "Speaker 2:").',
      'Return only the spoken transcript text without commentary.',
    ].join(' ');

    const result = await callGeminiAudioTranscription({
      model: config.transcriptionModel,
      apiKey: config.apiKey,
      parts: [
        {
          inlineData: {
            mimeType: normalizedMimeType,
            data: audioBase64,
          },
        },
        { text: prompt },
      ],
    });

    let activeTranscriptId = transcriptId ?? null;

    if (recordingId && !result.noSpeechDetected) {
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
        const { error: segError } = await auth.supabase.from('transcript_segments').upsert(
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

    return jsonResponse({
      transcriptId: activeTranscriptId,
      segmentIndex,
      text: result.text,
      noSpeechDetected: result.noSpeechDetected,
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
