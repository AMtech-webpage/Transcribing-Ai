import 'jsr:@supabase/functions-js/edge-runtime.d.ts';
import { requireAuthenticatedUser } from '../_shared/auth.ts';
import { corsHeaders, errorResponse, jsonResponse } from '../_shared/cors.ts';
import {
  callGeminiGenerateContent,
  GeminiApiError,
  getGeminiSecretConfig,
} from '../_shared/gemini.ts';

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
      const apiKeySet = Boolean(Deno.env.get('GEMINI_API_KEY')?.trim());
      const transcriptionModel =
        Deno.env.get('GEMINI_TRANSCRIPTION_MODEL')?.trim() || 'gemini-3.5-transcribe';
      const intelligenceModel =
        Deno.env.get('GEMINI_INTELLIGENCE_MODEL')?.trim() || 'gemini-4-hydrogen';

      return jsonResponse({
        ok: apiKeySet,
        geminiApiKeyConfigured: apiKeySet,
        transcriptionModel,
        intelligenceModel,
      });
    }

    const config = getGeminiSecretConfig();
    const transcriptText = body.transcriptText?.trim() ?? '';

    if (!transcriptText) {
      return errorResponse(
        'A non-empty lecture transcript is required for this AI action.',
        400,
        'MISSING_TRANSCRIPT'
      );
    }

    // 1. INTELLIGENT TRANSCRIPT CORRECTION
    if (body.action === 'correct_transcript') {
      const result = await callGeminiGenerateContent({
        model: config.intelligenceModel,
        apiKey: config.apiKey,
        systemInstruction:
          'You are an academic transcription editor. Fix spelling, grammar, punctuation, and obvious speech-recognition slips when strongly supported by context. NEVER invent missing statements, NEVER summarize, and NEVER alter technical terminology, scientific definitions, proper names, or the lecturer’s meaning. Flag any uncertain edits.',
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
            text: `Proofread and correct the following lecture transcript while strictly preserving meaning and technical terms:\n\n${transcriptText}`,
          },
        ],
      });

      const parsed = JSON.parse(result.text) as {
        correctedText: string;
        uncertainSpans: Array<{ original: string; suggested: string; reason: string }>;
      };

      if (body.transcriptId) {
        await auth.supabase
          .from('transcripts')
          .update({
            corrected_text: parsed.correctedText,
            intelligence_model: result.model,
            is_corrected: true,
          })
          .eq('id', body.transcriptId)
          .eq('user_id', auth.user.id);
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

      const parsed = JSON.parse(result.text) as {
        shortSummary: string;
        detailedSummary: string;
        topics: string[];
        importantPoints: string[];
        keyConcepts: Array<{ term: string; definition: string }>;
        examples: string[];
      };

      if (body.transcriptId) {
        await auth.supabase.from('ai_summaries').insert({
          transcript_id: body.transcriptId,
          user_id: auth.user.id,
          summary_text: `${parsed.shortSummary}\n\n${parsed.detailedSummary}`,
          topics: parsed.topics,
          key_concepts: parsed.keyConcepts,
          examples: parsed.examples,
          model_used: result.model,
        });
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
            text: `Generate "${noteType}" study materials for "${body.title || 'Lecture'}". Include clear sections, flashcards, and practice questions (including multiple-choice options where appropriate).\n\nTranscript:\n${transcriptText}`,
          },
        ],
      });

      const parsed = JSON.parse(result.text) as {
        title: string;
        sections: Array<{ heading: string; bullets: string[] }>;
        flashcards: Array<{ front: string; back: string }>;
        practiceQuestions: Array<{
          question: string;
          options?: string[];
          answer: string;
          explanation: string;
        }>;
      };

      if (body.transcriptId) {
        await auth.supabase.from('study_notes').insert({
          transcript_id: body.transcriptId,
          user_id: auth.user.id,
          note_type: noteType,
          title: parsed.title || `${body.title || 'Lecture'} — ${noteType}`,
          content_json: parsed,
        });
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
