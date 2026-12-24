import express, { Request, Response } from 'express';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';
import {
  PRESCRIPTION_OCR_SYSTEM_INSTRUCTION,
  PRESCRIPTION_RESPONSE_SCHEMA,
  FOOD_TIMING_SCHEMA,
  SERVER_GEMINI_MODELS,
  createTranslationSchema,
  isQuotaExceededError,
} from './src/services/geminiPrompts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = process.env.PORT ? parseInt(process.env.PORT, 10) : 3000;

// High payload limit for high-resolution medical prescription photos
app.use(express.json({ limit: '20mb' }));
app.use(express.urlencoded({ extended: true, limit: '20mb' }));

function createGeminiClient(apiKey: string) {
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

// Track per-model 429 RESOURCE_EXHAUSTED cooldowns so exhausted free-tier models
// are skipped automatically without failing or logging noise on every request.
const modelCooldownUntil: Record<string, number> = {};

function recordModelCooldown(modelName: string, err: any): void {
  if (!isQuotaExceededError(err)) return;
  const msg = String(err?.message || err || '');
  const retryMatch = msg.match(/"retryDelay"\s*:\s*"(\d+)s"/i);
  const retrySec = retryMatch ? parseInt(retryMatch[1], 10) : 300;
  // Cap cooldown between 60s and 1 hour (server restarts also clear in-memory map)
  const clampedMs = Math.min(Math.max(retrySec * 1000, 60_000), 3_600_000);
  modelCooldownUntil[modelName] = Date.now() + clampedMs;
}

function getOrderedCandidateModels(preferredModels: string[]): string[] {
  const now = Date.now();
  const ready = preferredModels.filter((m) => (modelCooldownUntil[m] || 0) <= now);
  if (ready.length > 0) return ready;
  // All cooled down: try the one whose cooldown expires earliest
  return [...preferredModels].sort(
    (a, b) => (modelCooldownUntil[a] || 0) - (modelCooldownUntil[b] || 0)
  );
}

// Health / Status endpoint
app.get('/api/health', (_req: Request, res: Response) => {
  res.json({
    status: 'ok',
    hasGeminiKey: !!process.env.GEMINI_API_KEY,
    timestamp: new Date().toISOString(),
  });
});

// REAL HANDWRITING READING WITH GEMINI
app.post('/api/parse-prescription', async (req: Request, res: Response) => {
  try {
    const { imageBase64, enhancedImageBase64, mimeType = 'image/jpeg' } = req.body;

    if (!imageBase64) {
      return res.status(400).json({
        error: 'Missing imageBase64 in request body.',
      });
    }

    // Strip data URL prefix if present
    const cleanBase64 = imageBase64.replace(/^data:image\/[a-zA-Z+]+;base64,/, '');
    const cleanEnhanced =
      typeof enhancedImageBase64 === 'string' && enhancedImageBase64.length > 0
        ? enhancedImageBase64.replace(/^data:image\/[a-zA-Z+]+;base64,/, '')
        : null;
    const hasDualImages = Boolean(cleanEnhanced && cleanEnhanced !== cleanBase64);

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return res.status(503).json({
        error: 'GEMINI_API_KEY is not configured in the server environment.',
        fallbackToManual: true,
      });
    }

    const ai = createGeminiClient(apiKey);
    const parseModels = getOrderedCandidateModels(SERVER_GEMINI_MODELS);
    let responseText: string | null = null;
    let lastParseError: any = null;

    const responseSchema = PRESCRIPTION_RESPONSE_SCHEMA;

    for (const modelName of parseModels) {
      try {
        const config: any = {
          systemInstruction: PRESCRIPTION_OCR_SYSTEM_INSTRUCTION,
          responseMimeType: 'application/json',
          responseSchema,
        };
        if (!modelName.startsWith('gemini-4')) {
          config.temperature = 0;
        }

        const parts: any[] = [
          {
            text: hasDualImages
              ? 'Inspect BOTH the cropped natural prescription photo and the high-contrast blue-ink-enhanced copy carefully from top to bottom. Count every medicine line (including faint, bottom, or unprefixed lines) and return ALL of them in ONLY the JSON object matching the schema.'
              : 'Transcribe and structure this prescription image following all rules and returning ONLY the JSON object matching the schema.',
          },
          {
            inlineData: {
              mimeType,
              data: cleanBase64,
            },
          },
        ];
        if (hasDualImages && cleanEnhanced) {
          parts.push({
            inlineData: {
              mimeType: 'image/jpeg',
              data: cleanEnhanced,
            },
          });
        }

        const response = await ai.models.generateContent({
          model: modelName,
          contents: { parts },
          config,
        });

        if (response.text) {
          responseText = response.text;
          break;
        }
      } catch (err: any) {
        lastParseError = err;
        recordModelCooldown(modelName, err);
        if (!isQuotaExceededError(err)) {
          console.info(`OCR fallback: ${modelName} unavailable, trying next model.`);
        }
        await new Promise((r) => setTimeout(r, 250));
      }
    }

    if (!responseText) {
      const quotaHit = isQuotaExceededError(lastParseError);
      return res.status(quotaHit ? 429 : 502).json({
        error: quotaHit
          ? 'The AI service is temporarily busy (quota limit reached). Please try again shortly or enter medicines manually.'
          : lastParseError?.message || 'Empty response received from Gemini.',
        fallbackToManual: true,
      });
    }

    try {
      const parsedData = JSON.parse(responseText);
      return res.json({
        success: true,
        data: parsedData,
      });
    } catch {
      return res.status(502).json({
        error: 'Failed to parse Gemini response as JSON.',
        rawText: responseText,
        fallbackToManual: true,
      });
    }
  } catch (error: any) {
    console.error('Error in /api/parse-prescription:', error);
    return res.status(500).json({
      error: error?.message || 'Failed to process prescription image with Gemini.',
      fallbackToManual: true,
    });
  }
});

// REAL PATIENT INSTRUCTION TRANSLATION & TRANSLITERATION WITH GEMINI
app.post('/api/translate', async (req: Request, res: Response) => {
  try {
    const { items, targetLanguage } = req.body;

    if (!items || !Array.isArray(items) || items.length === 0 || !targetLanguage) {
      return res.status(400).json({
        error: 'Missing items or targetLanguage in request body.',
      });
    }

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return res.status(503).json({
        error: 'GEMINI_API_KEY is not configured in the server environment.',
        offlineOnly: true,
      });
    }

    const ai = createGeminiClient(apiKey);

    const systemInstruction = `Translate patient medication instructions into simple everyday ${targetLanguage}, at about a 6th-grade reading level. Keep every number, dose, strength, and medicine name exactly unchanged. Transliterate medicine names into the target script without translating them. Do not add, remove, or soften any instruction. Do not give medical advice. Return only JSON.`;

    const candidateModels = getOrderedCandidateModels(SERVER_GEMINI_MODELS);
    let responseText: string | null = null;
    let lastError: any = null;

    const translateSchema = createTranslationSchema(targetLanguage);

    for (const modelName of candidateModels) {
      try {
        const config: any = {
          systemInstruction,
          responseMimeType: 'application/json',
          responseSchema: translateSchema,
        };
        if (!modelName.startsWith('gemini-4')) {
          config.temperature = 0;
        }

        const response = await ai.models.generateContent({
          model: modelName,
          contents: `Target language: ${targetLanguage}\nItems:\n${JSON.stringify(items, null, 2)}`,
          config,
        });
        if (response.text) {
          responseText = response.text;
          break;
        }
      } catch (err: any) {
        lastError = err;
        recordModelCooldown(modelName, err);
        if (!isQuotaExceededError(err)) {
          console.info(`Translation fallback: ${modelName} unavailable, trying next model.`);
        }
        await new Promise((r) => setTimeout(r, 250));
      }
    }

    if (!responseText) {
      const quotaHit = isQuotaExceededError(lastError);
      return res.status(quotaHit ? 429 : 502).json({
        error: quotaHit
          ? 'AI translation limit reached for now. Showing built-in offline translation.'
          : lastError?.message || 'Empty or unavailable response from Gemini models.',
        fallbackToOffline: true,
      });
    }

    try {
      const parsedData = JSON.parse(responseText);
      const translationsArray = Array.isArray(parsedData)
        ? parsedData
        : Array.isArray(parsedData?.translations)
        ? parsedData.translations
        : [];
      return res.json({
        success: true,
        data: translationsArray,
      });
    } catch {
      return res.status(502).json({
        error: 'Failed to parse Gemini response as JSON.',
        rawText: responseText,
      });
    }
  } catch (error: any) {
    console.error('Error in /api/translate:', error);
    return res.status(500).json({
      error: error?.message || 'Failed to translate instructions with Gemini.',
    });
  }
});

// STRICT FOOD TIMING LOOKUP FALLBACK FOR MEDICINES NOT IN LOCAL REFERENCE
app.post('/api/suggest-food-timing', async (req: Request, res: Response) => {
  try {
    const { medicineName, genericName } = req.body;
    const cleanName = typeof medicineName === 'string' ? medicineName.trim() : '';
    const cleanGeneric = typeof genericName === 'string' ? genericName.trim() : '';

    if (!cleanName) {
      return res.status(400).json({ error: 'Missing medicineName' });
    }

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return res.json({ success: true, foodTiming: null });
    }

    const ai = createGeminiClient(apiKey);
    const schema = FOOD_TIMING_SCHEMA;

    const candidates = getOrderedCandidateModels(SERVER_GEMINI_MODELS);
    let foodTiming: string | null = null;

    for (const modelName of candidates) {
      try {
        const config: any = {
          systemInstruction:
            'Return only the commonly labeled food timing for this medicine in JSON, or null if unsure.',
          responseMimeType: 'application/json',
          responseSchema: schema,
        };
        if (!modelName.startsWith('gemini-4')) {
          config.temperature = 0;
        }

        const prompt = cleanGeneric
          ? `Medicine: ${cleanName} (Generic: ${cleanGeneric})`
          : `Medicine: ${cleanName}`;

        const response = await ai.models.generateContent({
          model: modelName,
          contents: prompt,
          config,
        });

        if (response.text) {
          const parsed = JSON.parse(response.text);
          const rawVal = typeof parsed?.foodTiming === 'string' ? parsed.foodTiming.trim().toLowerCase() : null;
          if (
            rawVal &&
            ['before_food', 'after_food', 'with_food', 'empty_stomach', 'bedtime', 'anytime'].includes(
              rawVal
            )
          ) {
            foodTiming = rawVal;
          }
          break;
        }
      } catch (err: any) {
        recordModelCooldown(modelName, err);
      }
    }

    return res.json({ success: true, foodTiming });
  } catch (error: any) {
    console.warn('Error in /api/suggest-food-timing:', error?.message || error);
    return res.json({ success: true, foodTiming: null });
  }
});

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`PillSync Express + Vite server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
