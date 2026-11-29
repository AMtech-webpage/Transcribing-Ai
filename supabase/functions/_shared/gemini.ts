export interface GeminiSecretConfig {
  apiKey: string;
  transcriptionModel: string;
  intelligenceModel: string;
}

export class GeminiApiError extends Error {
  status: number;
  code: string;

  constructor(message: string, status: number, code: string) {
    super(message);
    this.name = 'GeminiApiError';
    this.status = status;
    this.code = code;
  }
}

export function getGeminiSecretConfig(): GeminiSecretConfig {
  const apiKey = Deno.env.get('GEMINI_API_KEY')?.trim() ?? '';
  const transcriptionModel =
    Deno.env.get('GEMINI_TRANSCRIPTION_MODEL')?.trim() || 'gemini-3.5-transcribe';
  const intelligenceModel =
    Deno.env.get('GEMINI_INTELLIGENCE_MODEL')?.trim() || 'gemini-4-hydrogen';

  if (!apiKey) {
    throw new GeminiApiError(
      'GEMINI_API_KEY is not configured in Supabase Edge Function secrets.',
      500,
      'MISSING_GEMINI_API_KEY'
    );
  }

  return {
    apiKey,
    transcriptionModel,
    intelligenceModel,
  };
}

interface GeminiPart {
  text?: string;
  inlineData?: {
    mimeType: string;
    data: string;
  };
}

interface GenerateContentOptions {
  model: string;
  apiKey: string;
  parts: GeminiPart[];
  systemInstruction?: string;
  responseMimeType?: 'text/plain' | 'application/json';
  responseSchema?: Record<string, unknown>;
}

export async function callGeminiGenerateContent(
  options: GenerateContentOptions
): Promise<{ text: string; model: string }> {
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
      // Ignore JSON parse failure on error body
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
        `Configured Gemini model "${options.model}" is unavailable or unsupported. Check GEMINI_TRANSCRIPTION_MODEL / GEMINI_INTELLIGENCE_MODEL secrets.`,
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
