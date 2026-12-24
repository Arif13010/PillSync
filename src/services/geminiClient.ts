/**
 * Client service to call the server-side Gemini OCR transcription route (/api/parse-prescription).
 * Returns typed structured prescription result matching PillSync's safety-critical OCR schema.
 * Supports abort signals, transient retries, and honest upload/validation phase callbacks.
 */

import { inferFormFromPrescription } from './formInference';
import { isFoodTimingApplicable } from '../config/medicineForms';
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
  if (typeof data.isPrescription !== 'boolean' || !Array.isArray(data.medicines)) {
    throw new Error('Transcription validation failed: incomplete prescription structure.');
  }

  data.warnings = Array.isArray(data.warnings) ? data.warnings : [];
  data.complaints = Array.isArray(data.complaints) ? data.complaints : [];
  if (data.followUp && typeof data.followUp.days === 'number' && Number.isFinite(data.followUp.days)) {
    data.followUp = {
      ...data.followUp,
      days: Math.round(data.followUp.days),
    };
  }

  data.medicines = data.medicines.map((m: any) => {
    const inferred = inferFormFromPrescription({
      name: m.name || m.bestGuess,
      genericName: m.genericName,
      rawText: m.rawHandwritingText || m.rawText,
      instructions: m.instructions,
      dose: m.dose,
      route: m.route,
      modelForm: m.form,
    });
    const baseFlags = Array.isArray(m.flags) ? [...m.flags] : [];
    if (inferred.markerFlag && !baseFlags.includes(inferred.markerFlag)) {
      baseFlags.push(inferred.markerFlag);
    }

    // Structured two-pass frequency object { morning, afternoon, night, bedtime } mirrors doseSchedule
    const freqObj =
      m.frequency && typeof m.frequency === 'object' && !Array.isArray(m.frequency)
        ? m.frequency
        : null;
    const mergedSchedule: DoseSchedule | null =
      m.doseSchedule && typeof m.doseSchedule === 'object'
        ? m.doseSchedule
        : freqObj
        ? {
            morning: freqObj.morning ?? 0,
            afternoon: freqObj.afternoon ?? 0,
            night: freqObj.night ?? 0,
            bedtime: freqObj.bedtime ?? 0,
          }
        : null;

    const rawFoodTiming = m.foodTiming || m.timing || null;
    const nonOral = inferred.form && !isFoodTimingApplicable(inferred.form);
    const resolvedTiming =
      nonOral || rawFoodTiming === 'not_related' ? 'unspecified' : rawFoodTiming;
    const resolvedFoodTiming = nonOral ? 'not_related' : rawFoodTiming;

    const isPrn = Boolean(m.isPrn ?? m.asNeeded);
    const safeConf =
      typeof m.confidence === 'number' && Number.isFinite(m.confidence)
        ? Math.max(0, Math.min(1, m.confidence))
        : 0.5;
    const normalizedCandidates: MedicineCandidate[] = Array.isArray(m.candidates)
      ? m.candidates
          .filter((c: any) => c && typeof c.name === 'string')
          .slice(0, 3)
          .map((c: any) => ({
            name: c.name,
            generic: typeof c.generic === 'string' ? c.generic : '',
            reason: typeof c.reason === 'string' ? c.reason : '',
          }))
      : [];

    // Ensure Soap form never falls back to "Use 1 dose."
    const normalizedDose =
      inferred.form === 'soap' && (!m.dose || /^\s*(use\s+)?1\s*dose\.?\s*$/i.test(m.dose))
        ? 'Use as directed during bath'
        : m.dose;

    const freqString =
      typeof m.frequency === 'string'
        ? m.frequency
        : m.frequencyCode || m.rawTimingShorthand || null;

    return {
      ...m,
      rawText: m.rawText || m.rawHandwritingText || '',
      rawHandwritingText: m.rawHandwritingText || m.rawText || '',
      rawTimingShorthand: m.rawTimingShorthand || m.frequencyCode || null,
      box_2d: Array.isArray(m.box_2d) && m.box_2d.length === 4 ? m.box_2d : null,
      name: m.name || (safeConf > 0.35 ? m.bestGuess || null : null),
      bestGuess: m.bestGuess || (safeConf > 0.35 ? m.name || null : null),
      candidates: normalizedCandidates,
      form: inferred.form,
      applicationArea: inferred.inferredArea || m.applicationArea || null,
      formCorrected: inferred.formCorrected,
      isAmbiguousForm: inferred.isAmbiguousForm,
      dose: normalizedDose,
      doseSchedule: mergedSchedule,
      foodTiming: resolvedFoodTiming,
      timing: resolvedTiming,
      frequency: freqString,
      flags: baseFlags,
      nameCorrected: !!m.nameCorrected,
      isPrn,
      asNeeded: isPrn,
      illegible: !!m.illegible,
      confidence: safeConf,
    };
  });

  return data;
}

export async function parsePrescriptionWithGemini(
  imageBase64: string,
  mimeType = 'image/jpeg',
  options?: ParsePrescriptionOptions
): Promise<PrescriptionParseResult> {
  const maxAttempts = options?.maxAttempts ?? 3;
  const timeoutMs = options?.timeoutMs ?? 45000;
  const directKey = getGeminiApiKey();

  if (shouldUseDirectGemini() && directKey) {
    const result = await parseDirectlyWithGemini(directKey, imageBase64, mimeType, options);
    options?.onPhase?.('validated');
    return result;
  }

  if (isNativeCapacitorApp() && !getServerBaseUrl() && !directKey) {
    const { runLocalOcrFallback } = await import('./localPrescriptionOcr');
    return runLocalOcrFallback(imageBase64, options);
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

      // If backend isn't present on mobile/static hosting: run direct Gemini if key is set, else offline OCR fallback.
      if (status === 404 || status === 405 || status === 503) {
        if (directKey) {
          const directRes = await parseDirectlyWithGemini(directKey, imageBase64, mimeType, options);
          options?.onPhase?.('validated');
          return directRes;
        }
        if (isNativeCapacitorApp()) {
          const { runLocalOcrFallback } = await import('./localPrescriptionOcr');
          return runLocalOcrFallback(imageBase64, options);
        }
      }

      const isTransientStatus = status === 429 || status === 502 || status === 503 || status === 504;
      if (status < 200 || status >= 300) {
        const msg = parsedJson?.error || `Server error ${status}`;
        const err: any = new Error(msg);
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
      throw err;
    }
  }

  throw lastError || new Error('Failed to read prescription.');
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
