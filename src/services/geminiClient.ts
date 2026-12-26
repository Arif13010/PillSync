/**
 * Client service to call the server-side Gemini OCR transcription route (/api/parse-prescription).
 * Returns typed structured prescription result matching PillSync's safety-critical OCR schema.
 * Supports abort signals, transient retries, and honest upload/validation phase callbacks.
 */

import {
  createDirectGeminiClient,
  getGeminiApiKey,
  getServerBaseUrl,
  isNativeCapacitorApp,
  resolveApiUrl,
  shouldUseDirectGemini,
} from './aiConfig';
import {
  CANDIDATE_GEMINI_MODELS,
  FOOD_TIMING_SCHEMA,
  isQuotaExceededError,
  runTwoPassPrescriptionOcr,
} from './geminiPrompts';
import { normalizeParsedPrescription } from '../utils/normalizeParsedPrescription';

export type PrescriptionFlag =
  | 'name_uncertain'
  | 'strength_uncertain'
  | 'dose_missing'
  | 'frequency_missing'
  | 'duration_missing'
  | 'timing_missing'
  | 'abbreviation_unknown'
  | 'look_alike_risk'
  | 'possible_overwriting'
  | 'handwriting_unclear'
  | 'partly_cut_off'
  | string;

export interface DoseSchedule {
  morning?: number | null;
  afternoon?: number | null;
  night?: number | null;
  bedtime?: number | null;
}

export interface MedicineCandidate {
  name: string;
  generic: string;
  reason: string;
}

export interface ParsedMedicineItem {
  rawText: string;
  rawHandwritingText?: string | null;
  rawTimingShorthand?: string | null;
  box_2d?: [number, number, number, number] | number[] | null;
  name: string | null;
  nameAsRead?: string | null;
  nameCorrected: boolean;
  bestGuess?: string | null;
  candidates?: MedicineCandidate[];
  genericName?: string | null;
  strength?: string | null;
  form?: string | null;
  applicationArea?: string | null;
  formCorrected?: boolean;
  isAmbiguousForm?: boolean;
  route?: string | null;
  dose?: string | null;
  frequencyCode?: string | null;
  frequencyPlain?: string | null;
  frequency?: string | null;
  doseSchedule?: DoseSchedule | null;
  timesPerDay?: number | null;
  foodTiming?:
    | 'before_food'
    | 'after_food'
    | 'with_food'
    | 'empty_stomach'
    | 'bedtime'
    | 'not_related'
    | string
    | null;
  timing?:
    | 'before_food'
    | 'after_food'
    | 'with_food'
    | 'empty_stomach'
    | 'bedtime'
    | 'anytime'
    | string
    | null;
  isPrn?: boolean;
  asNeeded: boolean;
  durationDays?: number | null;
  durationText?: string | null;
  instructions?: string | null;
  confidence: number;
  illegible: boolean;
  flags: PrescriptionFlag[];
  timingSource?: 'explicit' | 'inferred';
  needsReview?: boolean;
  reviewNote?: string | null;
  naturalInstruction?: string;
}

export interface PrescriptionFollowUp {
  text?: string | null;
  days?: number | null;
}

export interface PrescriptionParseResult {
  isPrescription: boolean;
  imageQuality: 'good' | 'fair' | 'poor' | string;
  warnings: string[];
  doctorName?: string | null;
  clinic?: string | null;
  specialty?: string | null;
  doctorRegistrationNumber?: string | null;
  patientName?: string | null;
  patientAge?: string | null;
  patientSex?: string | null;
  date?: string | null;
  diagnosis?: string | null;
  complaints?: string[];
  followUp?: PrescriptionFollowUp | null;
  followUpDays?: number | null;
  notes?: string | null;
  modelUsed?: string | null;
  medicines: ParsedMedicineItem[];
}

export interface ParsePrescriptionOptions {
  signal?: AbortSignal;
  timeoutMs?: number;
  maxAttempts?: number;
  enhancedImageBase64?: string;
  onPhase?: (
    phase: 'sending' | 'awaiting_model' | 'headers_received' | 'validating' | 'validated',
    uploadFraction?: number
  ) => void;
  onRetry?: (attempt: number, maxAttempts: number) => void;
}

export function normalizeTimingValue(rawTiming?: string | null): string {
  if (!rawTiming) return 'unspecified';
  const t = rawTiming.toLowerCase().trim();
  if (t === 'before_food' || t === 'before food') return 'before food';
  if (t === 'after_food' || t === 'after food') return 'after food';
  if (t === 'with_food' || t === 'with food') return 'with food';
  if (t === 'empty_stomach' || t === 'empty stomach') return 'empty stomach';
  if (t === 'bedtime') return 'bedtime';
  if (t === 'anytime') return 'unspecified';
  return rawTiming;
}

function createAbortError(): Error {
  const err = new Error('Request cancelled');
  err.name = 'AbortError';
  return err;
}

function sleepAbortable(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(createAbortError());
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(createAbortError());
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

function sendXhrParseRequest(
  payload: string,
  timeoutMs: number,
  options?: ParsePrescriptionOptions
): Promise<{ status: number; bodyText: string }> {
  return new Promise((resolve, reject) => {
    const signal = options?.signal;
    if (signal?.aborted) {
      reject(createAbortError());
      return;
    }

    const xhr = new XMLHttpRequest();
    xhr.open('POST', resolveApiUrl('/api/parse-prescription'), true);
    xhr.setRequestHeader('Content-Type', 'application/json');
    xhr.timeout = timeoutMs;

    const cleanup = () => {
      signal?.removeEventListener('abort', onAbort);
    };

    const onAbort = () => {
      xhr.abort();
      cleanup();
      reject(createAbortError());
    };
    signal?.addEventListener('abort', onAbort, { once: true });

    let headersNotified = false;
    xhr.upload.onprogress = (evt) => {
      if (evt.lengthComputable && evt.total > 0) {
        options?.onPhase?.('sending', evt.loaded / evt.total);
      }
    };
    xhr.upload.onload = () => {
      options?.onPhase?.('sending', 1);
      options?.onPhase?.('awaiting_model', 1);
    };

    xhr.onreadystatechange = () => {
      if (xhr.readyState === XMLHttpRequest.HEADERS_RECEIVED && !headersNotified) {
        headersNotified = true;
        options?.onPhase?.('headers_received', 1);
      }
    };

    xhr.onload = () => {
      cleanup();
      resolve({ status: xhr.status, bodyText: xhr.responseText });
    };

    xhr.onerror = () => {
      cleanup();
      const netErr: any = new Error('Network error while connecting to PillSync service.');
      netErr.retryable = true;
      reject(netErr);
    };

    xhr.ontimeout = () => {
      cleanup();
      const toErr: any = new Error('The request timed out while reading handwriting.');
      toErr.retryable = true;
      reject(toErr);
    };

    options?.onPhase?.('sending', 0);
    xhr.send(payload);
  });
}

async function parseDirectlyWithGemini(
  apiKey: string,
  imageBase64: string,
  mimeType: string,
  options?: ParsePrescriptionOptions
): Promise<PrescriptionParseResult> {
  const signal = options?.signal;
  if (signal?.aborted) throw createAbortError();

  options?.onPhase?.('sending', 1);
  options?.onPhase?.('awaiting_model', 1);

  const cleanBase64 = imageBase64.replace(/^data:image\/[a-zA-Z+]+;base64,/, '');
  const cleanEnhanced = options?.enhancedImageBase64
    ? options.enhancedImageBase64.replace(/^data:image\/[a-zA-Z+]+;base64,/, '')
    : null;
  const ai = await createDirectGeminiClient(apiKey);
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

  let responseText: string | null = null;
  let modelUsed = '';
  try {
    const out = await runTwoPassPrescriptionOcr({
      ai,
      imageParts,
      models: CANDIDATE_GEMINI_MODELS,
      isAborted: () => Boolean(signal?.aborted),
      onPhase: (phase) => {
        if (phase === 'pass1' || phase === 'pass2') {
          options?.onPhase?.('awaiting_model', 1);
        } else if (phase === 'fallback') {
          options?.onRetry?.(2, 2);
        }
      },
      onModelError: (modelName, err) => {
        if (!isQuotaExceededError(err)) {
          console.info(`Direct OCR fallback: ${modelName} unavailable, trying next model.`);
        }
      },
    });
    options?.onPhase?.('headers_received', 1);
    responseText = out.rawJson;
    modelUsed = out.modelUsed;
  } catch (err: any) {
    if (err?.name === 'AbortError' || signal?.aborted) throw err;
    const quotaHit = isQuotaExceededError(err);
    throw new Error(
      quotaHit
        ? 'Gemini API quota limit reached. Please try again shortly or enter medicines manually.'
        : err?.message || 'Failed to read prescription with Gemini API.'
    );
  }

  options?.onPhase?.('validating');
  const data = JSON.parse(responseText) as PrescriptionParseResult;
  data.modelUsed = modelUsed;
  return normalizeParsedPrescriptionResult(data);
}

function normalizeParsedPrescriptionResult(data: PrescriptionParseResult): PrescriptionParseResult {
  return normalizeParsedPrescription(data);
}

function humanizeOcrError(err: any): string {
  const msg = String(err?.message || err || '').trim();
  if (!msg) return 'Could not read prescription right now. Please try again.';
  if (/API_KEY_INVALID|invalid api key|API key not valid|PERMISSION_DENIED|"code":401|"code":403/i.test(msg)) {
    return 'Your Gemini API key appears invalid or restricted. Please check it in Settings.';
  }
  if (/RESOURCE_EXHAUSTED|"code":429|quota exceeded|rate[- ]?limit/i.test(msg)) {
    return 'Too many scan requests right now. Please wait a minute and tap Retry.';
  }
  if (/timed?\s*out|ETIMEDOUT|deadline exceeded/i.test(msg)) {
    return 'Reading took too long. Check your internet connection or retake a closer, clearer photo and tap Retry.';
  }
  if (/UNAVAILABLE|high demand|"code":503|overloaded/i.test(msg)) {
    return 'AI handwriting reader is temporarily busy. Please tap Retry in a few seconds.';
  }
  if (/not[_\s-]?found|no longer available|"code":404/i.test(msg)) {
    return 'The configured AI model is unavailable right now. Please tap Retry.';
  }
  if (msg.startsWith('{') || msg.includes('"error"')) {
    return 'Could not complete online prescription scan. Please tap Retry.';
  }
  return msg;
}

export async function parsePrescriptionWithGemini(
  imageBase64: string,
  mimeType = 'image/jpeg',
  options?: ParsePrescriptionOptions
): Promise<PrescriptionParseResult> {
  const maxAttempts = options?.maxAttempts ?? 3;
  const timeoutMs = options?.timeoutMs ?? 60000;
  const directKey = getGeminiApiKey();

  // Direct online Gemini OCR on mobile/web when user entered an API key in Settings.
  if (shouldUseDirectGemini() && directKey) {
    try {
      const result = await parseDirectlyWithGemini(directKey, imageBase64, mimeType, options);
      options?.onPhase?.('validated');
      return result;
    } catch (err: any) {
      if (err?.name === 'AbortError' || options?.signal?.aborted) {
        throw err;
      }
      throw new Error(humanizeOcrError(err));
    }
  }

  // Online-only: on standalone APK without a server URL or API key, prompt clearly instead of using offline Tesseract.
  if (isNativeCapacitorApp() && !getServerBaseUrl() && !directKey) {
    throw new Error(
      'Online scanning requires a Gemini API key (or backend server URL). Tap below to add your free key in Settings.'
    );
  }

  const rawEnhanced = options?.enhancedImageBase64;
  // Send BOTH cropped natural image AND high-contrast ink-boosted image when within budget (~12 MB JSON)
  const includeEnhanced =
    Boolean(rawEnhanced) &&
    rawEnhanced !== imageBase64 &&
    imageBase64.length + (rawEnhanced?.length || 0) < 12 * 1024 * 1024;
  const payload = JSON.stringify(
    includeEnhanced
      ? { imageBase64, enhancedImageBase64: rawEnhanced, mimeType }
      : { imageBase64, mimeType }
  );

  let lastError: any = null;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    if (options?.signal?.aborted) {
      throw createAbortError();
    }

    if (attempt > 1) {
      options?.onRetry?.(attempt, maxAttempts);
    }

    try {
      const { status, bodyText } = await sendXhrParseRequest(payload, timeoutMs, options);

      let parsedJson: any = null;
      try {
        parsedJson = JSON.parse(bodyText);
      } catch {
        // leave null
      }

      // If backend isn't present on mobile/static hosting or reports missing server secret:
      // run direct online Gemini if the user added a key, else prompt clearly.
      // Do NOT treat upstream Gemini 503 overload as a missing server.
      const isMissingBackend =
        status === 404 || status === 405 || Boolean(parsedJson?.missingServerKey);
      if (isMissingBackend) {
        if (directKey) {
          try {
            const directRes = await parseDirectlyWithGemini(directKey, imageBase64, mimeType, options);
            options?.onPhase?.('validated');
            return directRes;
          } catch (directErr: any) {
            if (directErr?.name === 'AbortError' || options?.signal?.aborted) {
              throw directErr;
            }
            throw new Error(humanizeOcrError(directErr));
          }
        }
        throw new Error(
          parsedJson?.missingServerKey
            ? 'The PillSync server is missing its Gemini API key configuration. Please contact support or add your own key in Settings.'
            : 'No PillSync backend server is reachable. Add your free Gemini API key in Settings to scan prescriptions online.'
        );
      }

      const isTransientStatus = status === 429 || status === 502 || status === 503 || status === 504;
      if (status < 200 || status >= 300) {
        const msg = parsedJson?.error || `Server error ${status}`;
        const err: any = new Error(humanizeOcrError(msg));
        err.retryable = isTransientStatus;
        throw err;
      }

      // Response arrived: run JSON & safety validation
      options?.onPhase?.('validating');

      if (!parsedJson || !parsedJson.success || !parsedJson.data) {
        throw new Error(parsedJson?.error || 'Invalid transcription format received.');
      }

      const data = normalizeParsedPrescriptionResult(parsedJson.data as PrescriptionParseResult);
      options?.onPhase?.('validated');
      return data;
    } catch (err: any) {
      if (err?.name === 'AbortError' || options?.signal?.aborted) {
        throw err;
      }
      lastError = err;

      if (attempt < maxAttempts && err?.retryable) {
        await sleepAbortable(1000, options?.signal);
        continue;
      }

      throw new Error(humanizeOcrError(lastError));
    }
  }

  throw new Error(humanizeOcrError(lastError));
}

export async function suggestFoodTimingWithGemini(
  medicineName: string,
  genericName?: string | null,
  signal?: AbortSignal
): Promise<string | null> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return null;
  const directKey = getGeminiApiKey();

  if (shouldUseDirectGemini() && directKey) {
    try {
      const ai = await createDirectGeminiClient(directKey);
      const prompt = genericName?.trim()
        ? `Medicine: ${medicineName.trim()} (Generic: ${genericName.trim()})`
        : `Medicine: ${medicineName.trim()}`;
      for (const modelName of CANDIDATE_GEMINI_MODELS) {
        if (signal?.aborted) return null;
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
            const parsed = JSON.parse(response.text);
            const raw = typeof parsed?.foodTiming === 'string' ? parsed.foodTiming.trim().toLowerCase() : null;
            if (!raw) return null;
            if (raw === 'anytime') return 'unspecified';
            return normalizeTimingValue(raw);
          }
        } catch {
          // try next model
        }
      }
      return null;
    } catch {
      return null;
    }
  }

  try {
    const res = await fetch(resolveApiUrl('/api/suggest-food-timing'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal,
      body: JSON.stringify({ medicineName, genericName }),
    });
    if (!res.ok) return null;
    const data = await res.json();
    const raw = data?.foodTiming;
    if (!raw || typeof raw !== 'string') return null;
    if (raw === 'anytime') return 'unspecified';
    return normalizeTimingValue(raw);
  } catch {
    return null;
  }
}
