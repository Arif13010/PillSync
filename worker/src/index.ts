import { GoogleGenAI } from '@google/genai';
import {
  FOOD_TIMING_SCHEMA,
  SERVER_GEMINI_MODELS,
  TRANSLATION_GEMINI_MODELS,
  createTranslationSchema,
  isQuotaExceededError,
  runTwoPassPrescriptionOcr,
} from '../../src/services/geminiPrompts';

const MAX_OCR_BODY_BYTES = 14 * 1024 * 1024; // 14 MB cap for dual base64 images
const MAX_TRANSLATE_BODY_BYTES = 256 * 1024; // 256 KB cap
const MAX_FOOD_TIMING_BODY_BYTES = 32 * 1024; // 32 KB cap

const VALID_FOOD_TIMINGS = new Set([
  'before_food',
  'after_food',
  'with_food',
  'empty_stomach',
  'bedtime',
  'anytime',
]);

const BASE_SECURITY_HEADERS: Record<string, string> = {
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
};

function getCorsHeaders(request: Request, allowedOriginsRaw: string): Record<string, string> {
  const origin = request.headers.get('Origin') || '';
  const allowList = allowedOriginsRaw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  let allowOrigin = '';
  if (allowList.includes('*')) {
    allowOrigin = '*';
  } else if (origin && allowList.includes(origin)) {
    allowOrigin = origin;
  }

  const headers: Record<string, string> = {
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Max-Age': '86400',
  };

  if (allowOrigin) {
    headers['Access-Control-Allow-Origin'] = allowOrigin;
    if (allowOrigin !== '*') {
      headers['Vary'] = 'Origin';
    }
  }

  return headers;
}

function isOriginAllowed(request: Request, allowedOriginsRaw: string): boolean {
  const origin = request.headers.get('Origin');
  // Native clients / curl without an Origin header are allowed; rate limiting still applies.
  if (!origin) return true;
  const allowList = allowedOriginsRaw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  return allowList.includes('*') || allowList.includes(origin);
}

function jsonResponse(
  body: Record<string, unknown>,
  status: number,
  corsHeaders: Record<string, string>
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...BASE_SECURITY_HEADERS,
      ...corsHeaders,
    },
  });
}

class PayloadTooLargeError extends Error {
  constructor(maxBytes: number) {
    super(`Request body exceeds ${maxBytes} bytes limit.`);
    this.name = 'PayloadTooLargeError';
  }
}

async function readJsonWithLimit(
  request: Request,
  maxBytes: number
): Promise<Record<string, unknown>> {
  const contentLengthHeader = request.headers.get('Content-Length');
  if (contentLengthHeader) {
    const declared = Number.parseInt(contentLengthHeader, 10);
    if (Number.isFinite(declared) && declared > maxBytes) {
      throw new PayloadTooLargeError(maxBytes);
    }
  }

  if (!request.body) {
    throw new Error('Request body is empty.');
  }

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      totalBytes += value.byteLength;
      if (totalBytes > maxBytes) {
        await reader.cancel();
        throw new PayloadTooLargeError(maxBytes);
      }
      chunks.push(value);
    }
  }

  const combined = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    combined.set(chunk, offset);
    offset += chunk.byteLength;
  }

  const text = new TextDecoder('utf-8').decode(combined);
  const parsed: unknown = JSON.parse(text);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Request body must be a JSON object.');
  }
  return parsed as Record<string, unknown>;
}

function getClientKey(request: Request): string {
  return request.headers.get('CF-Connecting-IP') || 'unknown';
}

function logEvent(fields: Record<string, string | number | boolean>): void {
  // Never log request bodies, image data, medicine names, patient info, or prompts.
  console.log(JSON.stringify(fields));
}

function createGeminiClient(apiKey: string): GoogleGenAI {
  return new GoogleGenAI({ apiKey });
}

async function handleParsePrescription(
  request: Request,
  env: Env,
  corsHeaders: Record<string, string>,
  startedAt: number
): Promise<Response> {
  const { success } = await env.OCR_RATE_LIMITER.limit({ key: getClientKey(request) });
  if (!success) {
    logEvent({
      event: 'rate_limited',
      path: '/api/parse-prescription',
      status: 429,
      durationMs: Date.now() - startedAt,
    });
    return jsonResponse(
      {
        error: 'Too many scan requests right now. Please wait a minute and try again.',
        fallbackToManual: true,
      },
      429,
      corsHeaders
    );
  }

  const apiKey = env.GEMINI_API_KEY;
  if (!apiKey) {
    return jsonResponse(
      {
        error: 'GEMINI_API_KEY secret is not configured on the PillSync proxy.',
        missingServerKey: true,
        fallbackToManual: true,
      },
      503,
      corsHeaders
    );
  }

  let body: Record<string, unknown>;
  try {
    body = await readJsonWithLimit(request, MAX_OCR_BODY_BYTES);
  } catch (err) {
    if (err instanceof PayloadTooLargeError) {
      return jsonResponse({ error: 'Prescription image is too large to process.' }, 413, corsHeaders);
    }
    return jsonResponse({ error: 'Invalid JSON request body.' }, 400, corsHeaders);
  }

  const imageBase64 = typeof body.imageBase64 === 'string' ? body.imageBase64 : '';
  const enhancedImageBase64 =
    typeof body.enhancedImageBase64 === 'string' ? body.enhancedImageBase64 : '';
  const mimeType =
    typeof body.mimeType === 'string' && /^image\/[a-zA-Z0-9.+-]+$/.test(body.mimeType)
      ? body.mimeType
      : 'image/jpeg';

  if (!imageBase64) {
    return jsonResponse({ error: 'Missing imageBase64 in request body.' }, 400, corsHeaders);
  }

  const cleanBase64 = imageBase64.replace(/^data:image\/[a-zA-Z+]+;base64,/, '');
  const cleanEnhanced = enhancedImageBase64
    ? enhancedImageBase64.replace(/^data:image\/[a-zA-Z+]+;base64,/, '')
    : null;

  const imageParts: Array<{ inlineData: { mimeType: string; data: string } }> = [
    {
      inlineData: {
        mimeType,
        data: cleanBase64,
      },
    },
  ];
  if (cleanEnhanced && cleanEnhanced !== cleanBase64) {
    imageParts.push({
      inlineData: {
        mimeType: 'image/jpeg',
        data: cleanEnhanced,
      },
    });
  }

  const ai = createGeminiClient(apiKey);
  try {
    const twoPass = await runTwoPassPrescriptionOcr({
      ai,
      imageParts,
      models: SERVER_GEMINI_MODELS,
      onModelError: (modelName, err) => {
        if (!isQuotaExceededError(err)) {
          logEvent({
            event: 'ocr_model_fallback',
            model: modelName,
            path: '/api/parse-prescription',
          });
        }
      },
    });

    const parsedData: unknown = JSON.parse(twoPass.rawJson);
    logEvent({
      event: 'ocr_ok',
      path: '/api/parse-prescription',
      status: 200,
      modelUsed: twoPass.modelUsed,
      durationMs: Date.now() - startedAt,
    });
    return jsonResponse(
      {
        success: true,
        modelUsed: twoPass.modelUsed,
        data: parsedData,
      },
      200,
      corsHeaders
    );
  } catch (err) {
    const quotaHit = isQuotaExceededError(err);
    const status = quotaHit ? 429 : 502;
    logEvent({
      event: 'ocr_error',
      path: '/api/parse-prescription',
      status,
      quotaHit,
      durationMs: Date.now() - startedAt,
    });
    return jsonResponse(
      {
        error: quotaHit
          ? 'The AI service is temporarily busy (quota limit reached). Please try again shortly or enter medicines manually.'
          : 'Could not read prescription right now. Please try again shortly.',
        fallbackToManual: true,
      },
      status,
      corsHeaders
    );
  }
}

async function handleTranslate(
  request: Request,
  env: Env,
  corsHeaders: Record<string, string>,
  startedAt: number
): Promise<Response> {
  const { success } = await env.GENERAL_RATE_LIMITER.limit({ key: getClientKey(request) });
  if (!success) {
    return jsonResponse(
      {
        error: 'Too many translation requests right now. Showing built-in offline translation.',
        fallbackToOffline: true,
      },
      429,
      corsHeaders
    );
  }

  const apiKey = env.GEMINI_API_KEY;
  if (!apiKey) {
    return jsonResponse(
      {
        error: 'GEMINI_API_KEY secret is not configured on the PillSync proxy.',
        missingServerKey: true,
        offlineOnly: true,
      },
      503,
      corsHeaders
    );
  }

  let body: Record<string, unknown>;
  try {
    body = await readJsonWithLimit(request, MAX_TRANSLATE_BODY_BYTES);
  } catch (err) {
    if (err instanceof PayloadTooLargeError) {
      return jsonResponse({ error: 'Translation payload too large.' }, 413, corsHeaders);
    }
    return jsonResponse({ error: 'Invalid JSON request body.' }, 400, corsHeaders);
  }

  const items = Array.isArray(body.items) ? body.items : [];
  const targetLanguage = typeof body.targetLanguage === 'string' ? body.targetLanguage.trim() : '';

  if (items.length === 0 || !targetLanguage) {
    return jsonResponse(
      { error: 'Missing items or targetLanguage in request body.' },
      400,
      corsHeaders
    );
  }

  const ai = createGeminiClient(apiKey);
  const systemInstruction = `Translate patient medication instructions into simple everyday ${targetLanguage}, at about a 6th-grade reading level. Keep every number, dose, strength, and medicine name exactly unchanged. Transliterate medicine names into the target script without translating them. Do not add, remove, or soften any instruction. Do not give medical advice. Return only JSON.`;
  const translateSchema = createTranslationSchema(targetLanguage);

  let responseText: string | null = null;
  let lastError: unknown = null;

  for (const modelName of TRANSLATION_GEMINI_MODELS) {
    try {
      const response = await ai.models.generateContent({
        model: modelName,
        contents: `Target language: ${targetLanguage}\nItems:\n${JSON.stringify(items, null, 2)}`,
        config: {
          systemInstruction,
          responseMimeType: 'application/json',
          responseSchema: translateSchema,
          ...(modelName.startsWith('gemini-4') ? {} : { temperature: 0 }),
        },
      });
      if (response.text) {
        responseText = response.text;
        break;
      }
    } catch (err) {
      lastError = err;
    }
  }

  if (!responseText) {
    const quotaHit = isQuotaExceededError(lastError);
    const status = quotaHit ? 429 : 502;
    logEvent({
      event: 'translate_error',
      path: '/api/translate',
      status,
      quotaHit,
      durationMs: Date.now() - startedAt,
    });
    return jsonResponse(
      {
        error: quotaHit
          ? 'AI translation limit reached for now. Showing built-in offline translation.'
          : 'AI translation is temporarily unavailable. Showing built-in offline translation.',
        fallbackToOffline: true,
      },
      status,
      corsHeaders
    );
  }

  try {
    const parsedData = JSON.parse(responseText) as Record<string, unknown> | unknown[];
    const translationsArray = Array.isArray(parsedData)
      ? parsedData
      : Array.isArray(parsedData.translations)
      ? parsedData.translations
      : [];
    logEvent({
      event: 'translate_ok',
      path: '/api/translate',
      status: 200,
      durationMs: Date.now() - startedAt,
    });
    return jsonResponse({ success: true, data: translationsArray }, 200, corsHeaders);
  } catch {
    return jsonResponse(
      { error: 'Failed to parse translation response.', fallbackToOffline: true },
      502,
      corsHeaders
    );
  }
}

async function handleSuggestFoodTiming(
  request: Request,
  env: Env,
  corsHeaders: Record<string, string>,
  startedAt: number
): Promise<Response> {
  const { success } = await env.GENERAL_RATE_LIMITER.limit({ key: getClientKey(request) });
  if (!success) {
    return jsonResponse({ success: true, foodTiming: null }, 200, corsHeaders);
  }

  let body: Record<string, unknown>;
  try {
    body = await readJsonWithLimit(request, MAX_FOOD_TIMING_BODY_BYTES);
  } catch {
    return jsonResponse({ error: 'Invalid request body.' }, 400, corsHeaders);
  }

  const cleanName = typeof body.medicineName === 'string' ? body.medicineName.trim() : '';
  const cleanGeneric = typeof body.genericName === 'string' ? body.genericName.trim() : '';
  if (!cleanName) {
    return jsonResponse({ error: 'Missing medicineName' }, 400, corsHeaders);
  }

  const apiKey = env.GEMINI_API_KEY;
  if (!apiKey) {
    return jsonResponse({ success: true, foodTiming: null }, 200, corsHeaders);
  }

  const ai = createGeminiClient(apiKey);
  let foodTiming: string | null = null;
  const prompt = cleanGeneric
    ? `Medicine: ${cleanName} (Generic: ${cleanGeneric})`
    : `Medicine: ${cleanName}`;

  for (const modelName of TRANSLATION_GEMINI_MODELS) {
    try {
      const response = await ai.models.generateContent({
        model: modelName,
        contents: prompt,
        config: {
          systemInstruction:
            'Return only the commonly labeled food timing for this medicine in JSON, or null if unsure.',
          responseMimeType: 'application/json',
          responseSchema: FOOD_TIMING_SCHEMA,
          ...(modelName.startsWith('gemini-4') ? {} : { temperature: 0 }),
        },
      });
      if (response.text) {
        const parsed = JSON.parse(response.text) as { foodTiming?: unknown };
        const rawVal =
          typeof parsed.foodTiming === 'string' ? parsed.foodTiming.trim().toLowerCase() : null;
        if (rawVal && VALID_FOOD_TIMINGS.has(rawVal)) {
          foodTiming = rawVal;
        }
        break;
      }
    } catch {
      // try next model
    }
  }

  logEvent({
    event: 'food_timing_ok',
    path: '/api/suggest-food-timing',
    status: 200,
    durationMs: Date.now() - startedAt,
  });
  return jsonResponse({ success: true, foodTiming }, 200, corsHeaders);
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const startedAt = Date.now();
    const url = new URL(request.url);
    const allowedOrigins = env.ALLOWED_ORIGINS || '*';
    const corsHeaders = getCorsHeaders(request, allowedOrigins);

    if (request.method === 'OPTIONS') {
      if (!isOriginAllowed(request, allowedOrigins)) {
        return new Response(null, { status: 403, headers: BASE_SECURITY_HEADERS });
      }
      return new Response(null, {
        status: 204,
        headers: { ...BASE_SECURITY_HEADERS, ...corsHeaders },
      });
    }

    if (!isOriginAllowed(request, allowedOrigins)) {
      return jsonResponse({ error: 'Origin not allowed.' }, 403, corsHeaders);
    }

    try {
      if (url.pathname === '/api/health' && request.method === 'GET') {
        return jsonResponse(
          {
            status: 'ok',
            service: 'pillsync-proxy',
            hasGeminiKey: Boolean(env.GEMINI_API_KEY),
            timestamp: new Date().toISOString(),
          },
          200,
          corsHeaders
        );
      }

      if (url.pathname === '/api/parse-prescription' && request.method === 'POST') {
        return await handleParsePrescription(request, env, corsHeaders, startedAt);
      }

      if (url.pathname === '/api/translate' && request.method === 'POST') {
        return await handleTranslate(request, env, corsHeaders, startedAt);
      }

      if (url.pathname === '/api/suggest-food-timing' && request.method === 'POST') {
        return await handleSuggestFoodTiming(request, env, corsHeaders, startedAt);
      }

      return jsonResponse({ error: 'Not found.' }, 404, corsHeaders);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown error';
      console.error(
        JSON.stringify({
          event: 'unhandled_error',
          path: url.pathname,
          method: request.method,
          error: message,
          durationMs: Date.now() - startedAt,
        })
      );
      return jsonResponse({ error: 'Internal server error.' }, 500, corsHeaders);
    }
  },
} satisfies ExportedHandler<Env>;
