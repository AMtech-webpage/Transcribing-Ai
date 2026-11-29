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

function getGeminiIntelligenceConfig(): { apiKey: string; intelligenceModel: string } {
  const apiKey = Deno.env.get('GEMINI_API_KEY')?.trim() ?? '';
  const intelligenceModel =
    Deno.env.get('GEMINI_INTELLIGENCE_MODEL')?.trim() || 'gemini-4-hydrogen';

  if (!apiKey) {
    throw new GeminiApiError(
      'GEMINI_API_KEY is not configured in Supabase Edge Function secrets.',
      500,
      'MISSING_GEMINI_API_KEY'
    );
  }

  return { apiKey, intelligenceModel };
}

async function callGeminiGenerateContent(options: {
  model: string;
  apiKey: string;
  parts: Array<{ text: string }>;
  systemInstruction?: string;
  responseMimeType?: 'text/plain' | 'application/json';
  responseSchema?: Record<string, unknown>;
}): Promise<{ text: string; model: string }> {
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    options.model
  )}:generateContent`;

  const payload: Record<string, unknown> = {
    contents: [
      {
        role: 'user',
        parts: options.parts,
      },
    ],
  };

  if (options.systemInstruction) {
    payload.systemInstruction = {
      parts: [{ text: options.systemInstruction }],
    };
  }

  const generationConfig: Record<string, unknown> = {};
  if (options.responseMimeType) {
    generationConfig.responseMimeType = options.responseMimeType;
  }
  if (options.responseSchema) {
    generationConfig.responseSchema = options.responseSchema;
  }
  if (Object.keys(generationConfig).length > 0) {
    payload.generationConfig = generationConfig;
  }

  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': options.apiKey,
    },
    body: JSON.stringify(payload),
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
        `Configured Gemini model "${options.model}" is unavailable or unsupported. Check GEMINI_INTELLIGENCE_MODEL in Supabase secrets.`,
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
    const finishReason = candidate?.finishReason;
    throw new GeminiApiError(
      finishReason
        ? `Gemini returned an empty response (reason: ${finishReason}).`
        : 'Gemini returned an empty response.',
      502,
      'EMPTY_GEMINI_RESPONSE'
    );
  }

  return { text, model: options.model };
}

function parseStructuredJson<T>(rawText: string): T {
  const cleaned = rawText
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  try {
    return JSON.parse(cleaned) as T;
  } catch {
    throw new GeminiApiError(
      'Gemini returned an unexpected response format. Please try again.',
      502,
      'INVALID_MODEL_JSON'
    );
  }
}

type IntelligenceAction =
  | 'health_check'
  | 'correct_transcript'
  | 'summarize_lecture'
  | 'generate_study_materials'
  | 'ask_question';

interface IntelligenceRequest {
  action: IntelligenceAction;
  transcriptId?: string;
  transcriptText?: string;
  title?: string;
  courseName?: string;
  customVocabulary?: string[];
  lowConfidenceWords?: string[];
  noteType?: 'detailed_notes' | 'flashcards' | 'practice_questions' | 'revision_sheet';
  question?: string;
  history?: Array<{ role: 'user' | 'assistant'; text: string }>;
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

  let body: IntelligenceRequest;
  try {
    body = await req.json();
  } catch {
    return errorResponse('Invalid JSON request body.', 400, 'INVALID_JSON');
  }

  try {
    if (body.action === 'health_check') {
      const geminiApiKeyConfigured = Boolean(Deno.env.get('GEMINI_API_KEY')?.trim());
      const deepgramApiKeyConfigured = Boolean(Deno.env.get('DEEPGRAM_API_KEY')?.trim());
      const transcriptionModel =
        Deno.env.get('DEEPGRAM_TRANSCRIPTION_MODEL')?.trim() || 'nova-3';
      const intelligenceModel =
        Deno.env.get('GEMINI_INTELLIGENCE_MODEL')?.trim() || 'gemini-4-hydrogen';

      return jsonResponse({
        ok: geminiApiKeyConfigured && deepgramApiKeyConfigured,
        geminiApiKeyConfigured,
        deepgramApiKeyConfigured,
        transcriptionModel,
        intelligenceModel,
      });
    }

    const config = getGeminiIntelligenceConfig();
    const transcriptText = body.transcriptText?.trim() ?? '';

    if (!transcriptText) {
      return errorResponse(
        'A non-empty lecture transcript is required for this AI action.',
        400,
        'MISSING_TRANSCRIPT'
      );
    }

    // 1. INTELLIGENT TRANSCRIPT CORRECTION (Nigerian-accented English & Domain Terminology Aware)
    if (body.action === 'correct_transcript') {
      const vocabList = Array.isArray(body.customVocabulary)
        ? body.customVocabulary.map((t) => String(t).trim()).filter(Boolean).slice(0, 100)
        : [];
      const lowConfList = Array.isArray(body.lowConfidenceWords)
        ? body.lowConfidenceWords.map((w) => String(w).trim()).filter(Boolean).slice(0, 60)
        : [];

      const contextLines: string[] = [];
      if (body.courseName?.trim()) {
        contextLines.push(`Course / Subject: ${body.courseName.trim()}`);
      }
      if (vocabList.length > 0) {
        contextLines.push(`Custom Course Vocabulary & Names: ${vocabList.join(', ')}`);
      }
      if (lowConfList.length > 0) {
        contextLines.push(
          `Words flagged with low ASR confidence (inspect carefully): ${lowConfList.join(', ')}`
        );
      }

      const result = await callGeminiGenerateContent({
        model: config.intelligenceModel,
        apiKey: config.apiKey,
        systemInstruction: [
          'You are an academic transcription editor specialising in Nigerian-accented English lectures.',
          'Understand that the lecturer may speak Nigerian English naturally, including Nigerian English cadence, phonological patterns, local academic expressions (e.g., carry-over, handout, screening, course mate), Nigerian names, places, and institutions.',
          'Fix obvious spelling, grammar, punctuation, and speech-recognition mishearings when strongly supported by context and the provided custom vocabulary.',
          'STRICT RULES:',
          '1. Preserve the lecturer’s original meaning, teaching style, and speaker labels/timestamps.',
          '2. Preserve technical terminology, scientific definitions, and proper names.',
          '3. NEVER invent sentences, examples, or missing information.',
          '4. NEVER replace unfamiliar Nigerian expressions or local idioms with unrelated standard-English words.',
          '5. When a phrase or low-confidence word is genuinely ambiguous, keep the closest wording or mark it in uncertainSpans for manual review instead of guessing.',
        ].join(' '),
        responseMimeType: 'application/json',
        responseSchema: {
          type: 'OBJECT',
          properties: {
            correctedText: { type: 'STRING' },
            uncertainSpans: {
              type: 'ARRAY',
              items: {
                type: 'OBJECT',
                properties: {
                  original: { type: 'STRING' },
                  suggested: { type: 'STRING' },
                  reason: { type: 'STRING' },
                },
                required: ['original', 'suggested', 'reason'],
              },
            },
          },
          required: ['correctedText', 'uncertainSpans'],
        },
        parts: [
          {
            text: `${
              contextLines.length > 0 ? `${contextLines.join('\n')}\n\n` : ''
            }Proofread and contextually correct the following lecture transcript while strictly preserving meaning, speaker labels, Nigerian expressions, and technical terms:\n\n${transcriptText}`,
          },
        ],
      });

      const parsed = parseStructuredJson<{
        correctedText: string;
        uncertainSpans: Array<{ original: string; suggested: string; reason: string }>;
      }>(result.text);

      if (body.transcriptId) {
        const { error: updateErr } = await auth.supabase
          .from('transcripts')
          .update({
            corrected_text: parsed.correctedText,
            intelligence_model: result.model,
            is_corrected: true,
            uncertain_spans: parsed.uncertainSpans ?? [],
          })
          .eq('id', body.transcriptId)
          .eq('user_id', auth.user.id);

        if (updateErr) {
          return errorResponse(
            'Transcript correction succeeded, but saving changes failed.',
            500,
            'DB_UPDATE_ERROR',
            updateErr.message
          );
        }
      }

      return jsonResponse({
        ...parsed,
        modelUsed: result.model,
      });
    }

    // 2. LECTURE SUMMARISATION
    if (body.action === 'summarize_lecture') {
      const result = await callGeminiGenerateContent({
        model: config.intelligenceModel,
        apiKey: config.apiKey,
        systemInstruction:
          'You are an academic study assistant. Summarise the lecture strictly from the provided transcript. Do not fabricate facts outside the transcript.',
        responseMimeType: 'application/json',
        responseSchema: {
          type: 'OBJECT',
          properties: {
            shortSummary: { type: 'STRING' },
            detailedSummary: { type: 'STRING' },
            topics: { type: 'ARRAY', items: { type: 'STRING' } },
            importantPoints: { type: 'ARRAY', items: { type: 'STRING' } },
            keyConcepts: {
              type: 'ARRAY',
              items: {
                type: 'OBJECT',
                properties: {
                  term: { type: 'STRING' },
                  definition: { type: 'STRING' },
                },
                required: ['term', 'definition'],
              },
            },
            examples: { type: 'ARRAY', items: { type: 'STRING' } },
          },
          required: [
            'shortSummary',
            'detailedSummary',
            'topics',
            'importantPoints',
            'keyConcepts',
            'examples',
          ],
        },
        parts: [
          {
            text: `Lecture Title: ${body.title || 'Lecture'}\n\nTranscript:\n${transcriptText}`,
          },
        ],
      });

      const parsed = parseStructuredJson<{
        shortSummary: string;
        detailedSummary: string;
        topics: string[];
        importantPoints: string[];
        keyConcepts: Array<{ term: string; definition: string }>;
        examples: string[];
      }>(result.text);

      if (body.transcriptId) {
        const { error: insertErr } = await auth.supabase.from('ai_summaries').insert({
          transcript_id: body.transcriptId,
          user_id: auth.user.id,
          summary_text: `${parsed.shortSummary}\n\n${parsed.detailedSummary}`,
          topics: parsed.topics,
          key_concepts: parsed.keyConcepts,
          examples: parsed.examples,
          model_used: result.model,
        });

        if (insertErr) {
          return errorResponse(
            'Summary generated, but saving to your account failed.',
            500,
            'DB_INSERT_ERROR',
            insertErr.message
          );
        }
      }

      return jsonResponse({
        ...parsed,
        modelUsed: result.model,
      });
    }

    // 3. STUDY MATERIALS (Notes, Flashcards, Practice Questions, Revision Sheet)
    if (body.action === 'generate_study_materials') {
      const noteType = body.noteType ?? 'detailed_notes';

      const result = await callGeminiGenerateContent({
        model: config.intelligenceModel,
        apiKey: config.apiKey,
        systemInstruction:
          'You are an academic study architect. Generate structured study materials grounded strictly in the provided lecture transcript.',
        responseMimeType: 'application/json',
        responseSchema: {
          type: 'OBJECT',
          properties: {
            title: { type: 'STRING' },
            sections: {
              type: 'ARRAY',
              items: {
                type: 'OBJECT',
                properties: {
                  heading: { type: 'STRING' },
                  bullets: { type: 'ARRAY', items: { type: 'STRING' } },
                },
                required: ['heading', 'bullets'],
              },
            },
            flashcards: {
              type: 'ARRAY',
              items: {
                type: 'OBJECT',
                properties: {
                  front: { type: 'STRING' },
                  back: { type: 'STRING' },
                },
                required: ['front', 'back'],
              },
            },
            practiceQuestions: {
              type: 'ARRAY',
              items: {
                type: 'OBJECT',
                properties: {
                  question: { type: 'STRING' },
                  options: { type: 'ARRAY', items: { type: 'STRING' } },
                  answer: { type: 'STRING' },
                  explanation: { type: 'STRING' },
                },
                required: ['question', 'answer', 'explanation'],
              },
            },
          },
          required: ['title', 'sections', 'flashcards', 'practiceQuestions'],
        },
        parts: [
          {
            text: `Generate "${noteType}" study materials for "${
              body.title || 'Lecture'
            }". Include clear sections, flashcards, and practice questions (including multiple-choice options where appropriate).\n\nTranscript:\n${transcriptText}`,
          },
        ],
      });

      const parsed = parseStructuredJson<{
        title: string;
        sections: Array<{ heading: string; bullets: string[] }>;
        flashcards: Array<{ front: string; back: string }>;
        practiceQuestions: Array<{
          question: string;
          options?: string[];
          answer: string;
          explanation: string;
        }>;
      }>(result.text);

      if (body.transcriptId) {
        const { error: insertErr } = await auth.supabase.from('study_notes').insert({
          transcript_id: body.transcriptId,
          user_id: auth.user.id,
          note_type: noteType,
          title: parsed.title || `${body.title || 'Lecture'} — ${noteType}`,
          content_json: parsed,
        });

        if (insertErr) {
          return errorResponse(
            'Study materials generated, but saving to your account failed.',
            500,
            'DB_INSERT_ERROR',
            insertErr.message
          );
        }
      }

      return jsonResponse({
        noteType,
        ...parsed,
        modelUsed: result.model,
      });
    }

    // 4. GROUNDED AI LECTURE ASSISTANT Q&A
    if (body.action === 'ask_question') {
      const question = body.question?.trim() ?? '';
      if (!question) {
        return errorResponse('Please enter a question to ask.', 400, 'MISSING_QUESTION');
      }

      const historyText = (body.history ?? [])
        .slice(-6)
        .map((m) => `${m.role === 'user' ? 'Student' : 'Assistant'}: ${m.text}`)
        .join('\n');

      const result = await callGeminiGenerateContent({
        model: config.intelligenceModel,
        apiKey: config.apiKey,
        systemInstruction: [
          'You are the WHISPERX Lecture Study Assistant.',
          'Answer using the provided lecture transcript as your primary source.',
          'Clearly distinguish what comes from the lecture transcript ("From the Lecture:") versus any supplementary external explanation ("Additional Context:").',
          'If the transcript does not cover the question, state that clearly before offering helpful academic context. Never fabricate quotes or claim the lecturer said something not in the transcript.',
        ].join(' '),
        parts: [
          {
            text: `Lecture Title: ${body.title || 'Lecture'}\n\nTranscript:\n${transcriptText}\n\n${
              historyText ? `Recent Conversation:\n${historyText}\n\n` : ''
            }Student Question: ${question}`,
          },
        ],
      });

      return jsonResponse({
        answer: result.text,
        modelUsed: result.model,
      });
    }

    return errorResponse(`Unsupported intelligence action: ${body.action}`, 400, 'INVALID_ACTION');
  } catch (err) {
    if (err instanceof GeminiApiError) {
      return errorResponse(err.message, err.status, err.code);
    }
    const message = err instanceof Error ? err.message : 'Unexpected Gemini intelligence error.';
    return errorResponse(message, 500, 'INTELLIGENCE_FAILED');
  }
});
