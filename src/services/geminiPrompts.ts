import { Type } from '@google/genai';
import { ALL_MEDICINE_FORM_IDS } from '../config/medicineForms';

/**
 * Online Gemini OCR model chain (benchmarked & hallucination-checked Dec 2026):
 * - OCR Primary: `gemini-3-flash-preview` (strongest cursive handwriting accuracy, 2.9s, 0 hallucinations on blank image)
 * - OCR Fallback 1: `gemini-3.5-flash-lite` (1.2s, 0 hallucinations on blank image)
 * - Translation/Food-timing Primary: `gemini-3.5-flash-lite` (836 ms avg JSON)
 * Note: `gemini-3.1-flash-lite*` hallucinated fake medicines on a blank 1x1 test image, so it is deprioritized behind verified models.
 * `gemini-3.8-flash` is kept last (frequent 503/timeout spikes).
 */
export const OCR_PRIMARY_MODEL = 'gemini-3-flash-preview';
export const OCR_FALLBACK_MODEL = 'gemini-3.5-flash-lite';
export const CANDIDATE_GEMINI_MODELS = [
  'gemini-3-flash-preview',
  'gemini-3.5-flash-lite',
  'gemini-3.8-flash',
];
export const SERVER_GEMINI_MODELS = [...CANDIDATE_GEMINI_MODELS];
export const TRANSLATION_GEMINI_MODELS = [
  'gemini-3.5-flash-lite',
  'gemini-3-flash-preview',
  'gemini-3.8-flash',
];

export const OCR_PER_MODEL_TIMEOUT_MS = 18000;

export const OCR_TEMPERATURE = 0.1;
export const OCR_FALLBACK_THINKING_BUDGET = 2048;

export function isQuotaExceededError(err: any): boolean {
  const status = err?.status || err?.code;
  const msg = String(err?.message || err || '');
  return (
    status === 429 ||
    msg.includes('"code":429') ||
    msg.includes('RESOURCE_EXHAUSTED') ||
    /quota exceeded|rate[- ]?limit/i.test(msg)
  );
}

export function shouldFallbackToFlash(err: any): boolean {
  const status = err?.status || err?.code;
  const msg = String(err?.message || err || '');
  if (isQuotaExceededError(err)) return true;
  if (
    status === 404 ||
    status === 408 ||
    status === 500 ||
    status === 502 ||
    status === 503 ||
    status === 504
  ) {
    return true;
  }
  return /not[_\s-]?found|no longer available|deprecated|unavailable|high demand|timed?\s*out|deadline exceeded|ETIMEDOUT|ECONNRESET|temporarily unavailable|overloaded/i.test(
    msg
  );
}

/**
 * Builds deterministic Gemini generation config for handwriting OCR:
 * - temperature: 0.1 (near-deterministic)
 * - responseMimeType: "application/json" + explicit responseSchema
 */
export function buildOcrGenerationConfig(
  _modelName: string,
  responseSchema: Record<string, any>,
  systemInstruction: string
): Record<string, any> {
  return {
    systemInstruction,
    temperature: OCR_TEMPERATURE,
    responseMimeType: 'application/json',
    responseSchema,
  };
}

// ---------------------------------------------------------------------------
// MANDATORY INDIAN MEDICAL SHORTHAND LEGEND (embedded in Pass 2 prompt)
// ---------------------------------------------------------------------------
const INDIAN_SHORTHAND_LEGEND = `INDIAN MEDICAL SHORTHAND LEGEND (parse directly into structured JSON fields)
- Dash patterns (morning-afternoon-night, optional 4th = bedtime):
  • 1-0-1 -> frequency { morning: 1, afternoon: 0, night: 1, bedtime: 0 }
  • 1-1-1 -> frequency { morning: 1, afternoon: 1, night: 1, bedtime: 0 }
  • 0-0-1 -> frequency { morning: 0, afternoon: 0, night: 1, bedtime: 0 }
  • 1-0-0 -> frequency { morning: 1, afternoon: 0, night: 0, bedtime: 0 }
  • 0-1-0 -> frequency { morning: 0, afternoon: 1, night: 0, bedtime: 0 }
  • Treat handwritten "o", "O", "-", "--", "---" as 0 (e.g. "o --- 1 (N)" -> 0-0-1 night:1).
  • Fractional doses: "½" or "1/2" -> 0.5.
- Latin abbreviations:
  • OD / QD = once daily -> morning: 1 unless night/bedtime is explicitly stated
  • BD / BID = twice daily -> morning: 1, night: 1
  • TDS / TID = three times daily -> morning: 1, afternoon: 1, night: 1
  • QID = four times daily -> morning: 1, afternoon: 1, night: 1, bedtime: 1
  • HS / QHS / "at night" / "nights" / nocte -> bedtime: 1 (or night: 1 when written "at night" / "for N nights")
  • SOS / PRN / "if required" / "when needed" -> isPrn: true, asNeeded: true
  • Stat = immediate single dose
  • LA = local application (topical route)
  • PO = by mouth; SL = sublingual; IM = intramuscular; IV = intravenous; q4h/q6h/q8h/q12h = every N hours; mane = morning
- Food timing (foodTiming field):
  • AC / B/F / "empty stomach" / "before breakfast" -> "before_food"
  • PC / A/F / "after food" / "after dinner" -> "after_food"
  • "with food" / "with meal" -> "with_food"
  • Topicals, creams, ointments, lotions, gels, soaps, shampoos, drops, inhalers, injections -> "not_related"
- Duration shorthand (durationDays integer):
  • "x 5d" / "5d" / "5/7" -> 5
  • "x 1/52" / "1 wk" / "1 week" -> 7
  • "x 2/52" / "2 wks" -> 14
  • "x 1/12" / "1 mo" / "1 month" -> 30
  • "for 2 nights" / "x 2 nights" -> durationDays: 2 AND night: 1
  • Deduplicate repeated follow-up day counts into a single integer in followUp.days.
- Anatomy shorthand (expand into applicationArea / complaints):
  • UL = Upper Limb
  • LL = Lower Limb
  • B/L = Bilateral
  • R/L = Right/Left
- Dosage forms (explicitly use schema enum — NEVER dump Soap into "other" with "Use 1 dose."):
  • Tab = tablet, Cap = capsule, Syp = syrup, Susp = suspension, Lot = lotion, Cr/Crm = cream,
    Oint = ointment, Gel = gel, Soap = soap, Shmp = shampoo, Drops/gtt = eye_drops / ear_drops / nasal_drops (only if site clear),
    Inh/Rotacap = inhaler, Powder/Sachet = powder_sachet, Inj = injection, Spray = spray, Sol/Soln = solution, Patch = patch, Sup = suppository.`;

// ---------------------------------------------------------------------------
// PASS 1 — VERBATIM TRANSCRIPTION & GEOMETRY
// ---------------------------------------------------------------------------
export const PASS1_TRANSCRIPTION_SYSTEM_INSTRUCTION = `You are Pass 1 (Verbatim Transcription & Geometry) of PillSync's clinical OCR engine for Indian medical prescriptions.

YOUR ONLY JOB IN PASS 1:
Read the prescription pad faithfully character-for-character and locate every medicine line BEFORE guessing or normalizing any drug brand name.

RULES:
1. Extract header metadata verbatim: clinic name, medical specialty (e.g. Dermatology, General Medicine, Pediatrics, Gynecology, Orthopedics), doctor name, registration number, patient name, patient age/sex, prescription date (YYYY-MM-DD, or null if year missing), and all complaints / diagnosis lines verbatim (e.g. "Scabies", "PC - upper back, UL", "Tinea cruris", "URI").
2. Extract follow-up advice verbatim in followUp.text and deduplicate the follow-up duration into ONE integer in followUp.days (e.g., if "Review after 5 days" appears or repeats, followUp.days = 5).
3. Scan top-to-bottom and left-to-right. Return EVERY prescribed medicine line under rawLines[] (including faint ink, bottom-edge lines, unnumbered lines, and lines without a Tab/Cap prefix). Never omit a line.
4. For each line return:
   - lineNumber (1-based)
   - rawHandwritingText: exact characters/shorthand visible on paper (use [unclear] for unreadable fragments)
   - formPrefix: exact prefix written (Tab, Cap, Syp, Lot, Cr, Oint, Soap, Gel, Drops, Inj, etc.) or null
   - rawTimingShorthand: exact timing/frequency/duration shorthand seen (e.g. "0-0-1", "HS", "BD", "OD", "x 2 nights", "LA", "5/7", "AC", "PC") or null
   - box_2d: normalized bounding box [ymin, xmin, ymax, xmax] on a 0–1000 integer scale tightly enclosing that medicine line (including its dosing sub-line beneath it).
5. Ignore struck-through lines (record a warning). Do not include lab investigations (CBC, LFT, X-ray) or general advice as medicine lines; place them in notes.
6. Return ONLY valid JSON matching the schema.`;

export const PASS1_TRANSCRIPTION_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    isPrescription: { type: Type.BOOLEAN },
    imageQuality: { type: Type.STRING, description: 'good, fair, or poor' },
    warnings: { type: Type.ARRAY, items: { type: Type.STRING } },
    clinic: { type: Type.STRING, nullable: true },
    specialty: {
      type: Type.STRING,
      nullable: true,
      description: 'Medical specialty inferred from pad header/diagnosis (e.g. Dermatology, General Medicine, Pediatrics)',
    },
    doctorName: { type: Type.STRING, nullable: true },
    doctorRegistrationNumber: { type: Type.STRING, nullable: true },
    patientName: { type: Type.STRING, nullable: true },
    patientAge: { type: Type.STRING, nullable: true },
    patientSex: { type: Type.STRING, nullable: true },
    date: { type: Type.STRING, nullable: true, description: 'YYYY-MM-DD or null' },
    diagnosis: { type: Type.STRING, nullable: true, description: 'Primary diagnosis verbatim or null' },
    complaints: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description: 'Presenting complaints verbatim (e.g. "Scabies", "PC - upper back, UL")',
    },
    followUp: {
      type: Type.OBJECT,
      nullable: true,
      properties: {
        text: { type: Type.STRING, nullable: true },
        days: { type: Type.INTEGER, nullable: true, description: 'Deduplicated integer follow-up days' },
      },
    },
    notes: { type: Type.STRING, nullable: true },
    rawLines: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          lineNumber: { type: Type.INTEGER },
          rawHandwritingText: { type: Type.STRING },
          formPrefix: { type: Type.STRING, nullable: true },
          rawTimingShorthand: { type: Type.STRING, nullable: true },
          box_2d: {
            type: Type.ARRAY,
            items: { type: Type.INTEGER },
            description: 'Normalized [ymin, xmin, ymax, xmax] bounding box on 0-1000 scale',
          },
        },
        required: ['lineNumber', 'rawHandwritingText', 'box_2d'],
      },
    },
  },
  required: ['isPrescription', 'imageQuality', 'warnings', 'rawLines'],
};

// ---------------------------------------------------------------------------
// PASS 2 — CLINICAL DISAMBIGUATION & INDIAN FORMULARY NORMALIZATION
// ---------------------------------------------------------------------------
export const PRESCRIPTION_OCR_SYSTEM_INSTRUCTION = `You are Pass 2 (Clinical Disambiguation & Indian Formulary Normalization) for PillSync, reading handwritten Indian prescriptions. You do NOT give medical advice or alter prescribed doses.

You receive the prescription image(s) AND the Pass 1 verbatim transcription JSON (clinic specialty, diagnosis/complaints, rawLines with box_2d, rawHandwritingText, rawTimingShorthand).

HARD CLINICAL SANITY RULE (MANDATORY)
- Always cross-check brand + dosage form prefix + clinic specialty + diagnosis coherence!
- Example: On a Dermatology / Scabies prescription, a "Soap" item MUST be evaluated against medicated / scabies soaps (e.g., Permethrin, Ketoconazole, Tetmosol, Scabper, Perobar, Sebamed, Cetaphil) and NEVER blindly decoded as an unrelated oral iron supplement (e.g., "Lixofer").
- Example: A topical cream/ointment/lotion on a Dermatology pad must be evaluated against real Indian dermatology topicals (e.g., Propysalic NF, Mometasone, Clobetasol, Permethrin / Nixiper, Fusidic acid, Clotrimazole, Calamine, Terbinafine, Betnovate) rather than phonetic hallucinations.
- Example: A syrup/drops on a Pediatrics pad must match pediatric formulations.

NEVER RETURN A USELESS BLANK BOX
- If line confidence >= 0.85 and exactly one Indian brand/generic matches, set name to that drug, nameCorrected=true (if corrected from raw) with nameAsRead populated, bestGuess=name, and candidates=[].
- Whenever confidence < 0.85:
  • STILL provide bestGuess (your strongest single reading when confidence > 0.35, otherwise null).
  • STILL populate candidates with 2–3 plausible real Indian brand/generic matches: [{ name, generic, reason }] grounded in the visible handwriting strokes, form prefix, specialty, and diagnosis.
  • Flag appropriately (name_uncertain, handwriting_unclear, look_alike_risk).
- Look-alike/sound-alike safety pairs (e.g. metformin/methotrexate, clonazepam/clonidine, hydroxyzine/hydralazine, cetirizine/sertraline, glipizide/glyburide) must carry "look_alike_risk".

${INDIAN_SHORTHAND_LEGEND}

FIELD RULES
- Preserve box_2d ([ymin, xmin, ymax, xmax], 0–1000 scale), rawHandwritingText, and rawTimingShorthand from Pass 1 for every medicine line.
- Set BOTH structured timing objects cleanly:
  • frequency: { morning, afternoon, night, bedtime } (numbers, 0 when unused, 0.5 for ½)
  • doseSchedule: mirror the exact same { morning, afternoon, night, bedtime } values
  • isPrn: true if SOS / PRN / as needed (mirror in asNeeded)
  • foodTiming: "before_food" | "after_food" | "with_food" | "empty_stomach" | "bedtime" | "not_related" | null (mirror oral values in timing; for topicals/soaps set foodTiming="not_related" and timing=null)
- For form="soap": NEVER output "Use 1 dose."; set dose="Use as directed during bath" if blank and instructions="Use as directed during bath" (plus frequency/duration when written).
- For cream/lotion/ointment/gel: set dose="Apply a thin layer" if blank and applicationArea (expanding UL/LL/B/L/R/L when written).
- For followUp.days: deduplicated integer only.
- Return ONLY one valid JSON object matching the schema.`;

export const PRESCRIPTION_RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    isPrescription: {
      type: Type.BOOLEAN,
      description: 'True if the image is a medical prescription, false otherwise',
    },
    imageQuality: {
      type: Type.STRING,
      description: 'Image legibility quality: good, fair, or poor',
    },
    warnings: {
      type: Type.ARRAY,
      description: 'Warnings about non-prescription image, poor quality, or ignored struck-through lines',
      items: { type: Type.STRING },
    },
    doctorName: { type: Type.STRING, nullable: true },
    clinic: { type: Type.STRING, nullable: true },
    specialty: {
      type: Type.STRING,
      nullable: true,
      description: 'Medical specialty (e.g. Dermatology, General Medicine, Pediatrics)',
    },
    doctorRegistrationNumber: { type: Type.STRING, nullable: true },
    patientName: { type: Type.STRING, nullable: true },
    patientAge: { type: Type.STRING, nullable: true },
    patientSex: { type: Type.STRING, nullable: true },
    date: {
      type: Type.STRING,
      nullable: true,
      description: 'Prescription date formatted YYYY-MM-DD, or null if missing/year missing',
    },
    diagnosis: { type: Type.STRING, nullable: true, description: 'Diagnosis/assessment verbatim or null' },
    complaints: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description: 'Presenting complaints (e.g. ["Scabies", "PC - upper back, UL"])',
    },
    followUp: {
      type: Type.OBJECT,
      nullable: true,
      properties: {
        text: { type: Type.STRING, nullable: true },
        days: { type: Type.INTEGER, nullable: true, description: 'Deduplicated integer follow-up days' },
      },
    },
    notes: { type: Type.STRING, nullable: true },
    medicines: {
      type: Type.ARRAY,
      description: 'Disambiguated medicines in exact order written',
      items: {
        type: Type.OBJECT,
        properties: {
          rawText: {
            type: Type.STRING,
            description: 'Exact line copied as read, using [unclear] for unreadable words',
          },
          rawHandwritingText: {
            type: Type.STRING,
            description: 'Verbatim characters/shorthand seen on paper from Pass 1',
          },
          rawTimingShorthand: {
            type: Type.STRING,
            nullable: true,
            description: 'Raw timing/frequency shorthand (e.g. 0-0-1, HS, BD, OD, x 2 nights, LA)',
          },
          box_2d: {
            type: Type.ARRAY,
            items: { type: Type.INTEGER },
            description: 'Normalized [ymin, xmin, ymax, xmax] bounding box on 0-1000 scale',
          },
          name: { type: Type.STRING, nullable: true },
          nameAsRead: { type: Type.STRING, nullable: true },
          nameCorrected: { type: Type.BOOLEAN },
          bestGuess: {
            type: Type.STRING,
            nullable: true,
            description: 'Best drug reading when confidence > 0.35 (never leave blank unnecessarily)',
          },
          candidates: {
            type: Type.ARRAY,
            description: '2-3 plausible Indian brand/generic matches whenever confidence < 0.85',
            items: {
              type: Type.OBJECT,
              properties: {
                name: { type: Type.STRING },
                generic: { type: Type.STRING },
                reason: { type: Type.STRING },
              },
              required: ['name', 'generic', 'reason'],
            },
          },
          genericName: { type: Type.STRING, nullable: true },
          strength: { type: Type.STRING, nullable: true },
          form: {
            type: Type.STRING,
            nullable: true,
            enum: ALL_MEDICINE_FORM_IDS,
            description: 'Explicit medicine form (including soap). Never dump soap into other.',
          },
          route: { type: Type.STRING, nullable: true },
          applicationArea: {
            type: Type.STRING,
            nullable: true,
            description: 'Expanded anatomy/site (e.g. affected area, upper limb, bilateral, face, scalp)',
          },
          dose: { type: Type.STRING, nullable: true },
          frequencyCode: { type: Type.STRING, nullable: true },
          frequencyPlain: { type: Type.STRING, nullable: true },
          frequency: {
            type: Type.OBJECT,
            nullable: true,
            properties: {
              morning: { type: Type.NUMBER, nullable: true },
              afternoon: { type: Type.NUMBER, nullable: true },
              night: { type: Type.NUMBER, nullable: true },
              bedtime: { type: Type.NUMBER, nullable: true },
            },
          },
          doseSchedule: {
            type: Type.OBJECT,
            nullable: true,
            properties: {
              morning: { type: Type.NUMBER, nullable: true },
              afternoon: { type: Type.NUMBER, nullable: true },
              night: { type: Type.NUMBER, nullable: true },
              bedtime: { type: Type.NUMBER, nullable: true },
            },
          },
          timesPerDay: { type: Type.NUMBER, nullable: true },
          foodTiming: {
            type: Type.STRING,
            nullable: true,
            enum: ['before_food', 'after_food', 'with_food', 'empty_stomach', 'bedtime', 'not_related'],
            description: 'AC/B/F -> before_food; PC/A/F -> after_food; topicals/soaps -> not_related',
          },
          timing: {
            type: Type.STRING,
            nullable: true,
            description: 'Oral timing mirror or null for topicals/soaps',
          },
          isPrn: { type: Type.BOOLEAN, description: 'True for SOS / PRN / as needed' },
          asNeeded: { type: Type.BOOLEAN },
          durationDays: { type: Type.INTEGER, nullable: true },
          durationText: { type: Type.STRING, nullable: true },
          instructions: { type: Type.STRING, nullable: true },
          confidence: { type: Type.NUMBER },
          illegible: { type: Type.BOOLEAN },
          flags: { type: Type.ARRAY, items: { type: Type.STRING } },
        },
        required: [
          'rawText',
          'rawHandwritingText',
          'nameCorrected',
          'isPrn',
          'asNeeded',
          'confidence',
          'illegible',
          'flags',
        ],
      },
    },
  },
  required: ['isPrescription', 'imageQuality', 'warnings', 'medicines'],
};

export interface TwoPassOcrOptions {
  ai: any;
  imageParts: Array<{ inlineData: { mimeType: string; data: string } }>;
  models?: string[];
  onPhase?: (phase: 'pass1' | 'pass2' | 'fallback') => void;
  onModelError?: (modelName: string, err: any) => void;
  isAborted?: () => boolean;
}

/**
 * Shared Two-Pass Clinical Reasoning OCR Runner:
 * - Primary model: gemini-2.5-pro (temperature: 0.1, strict responseSchema)
 * - Automatic fallback to gemini-2.5-flash (thinkingConfig enabled) ONLY on rate limit / timeout / 503/504
 */
export async function runTwoPassPrescriptionOcr(
  options: TwoPassOcrOptions
): Promise<{ rawJson: string; modelUsed: string; pass1: Record<string, any> }> {
  const models = options.models && options.models.length > 0 ? options.models : CANDIDATE_GEMINI_MODELS;
  let lastErr: any = null;

  for (let i = 0; i < models.length; i++) {
    const modelName = models[i];
    if (options.isAborted?.()) {
      const abortErr = new Error('Request cancelled');
      abortErr.name = 'AbortError';
      throw abortErr;
    }

    try {
      // PASS 1: Verbatim Transcription & Geometry
      options.onPhase?.('pass1');
      const pass1Config = {
        ...buildOcrGenerationConfig(
          modelName,
          PASS1_TRANSCRIPTION_SCHEMA,
          PASS1_TRANSCRIPTION_SYSTEM_INSTRUCTION
        ),
        abortSignal: AbortSignal.timeout(OCR_PER_MODEL_TIMEOUT_MS),
      };
      const pass1Prompt =
        options.imageParts.length > 1
          ? 'Inspect BOTH the cropped natural prescription photo and the high-contrast enhanced copy. Transcribe EVERY prescription line verbatim with box_2d [ymin, xmin, ymax, xmax] coordinates (0-1000 scale), clinic specialty, and diagnosis/complaints.'
          : 'Inspect the entire prescription image. Transcribe EVERY prescription line verbatim with box_2d [ymin, xmin, ymax, xmax] coordinates (0-1000 scale), clinic specialty, and diagnosis/complaints.';

      const pass1Resp = await options.ai.models.generateContent({
        model: modelName,
        contents: {
          parts: [{ text: pass1Prompt }, ...options.imageParts],
        },
        config: pass1Config,
      });

      if (!pass1Resp?.text) {
        throw new Error(`Pass 1 returned empty response from ${modelName}.`);
      }

      const pass1Json = JSON.parse(pass1Resp.text) as Record<string, any>;

      // Short-circuit cleanly if image is not a medical prescription
      if (pass1Json.isPrescription === false) {
        return {
          rawJson: JSON.stringify({
            ...pass1Json,
            medicines: [],
          }),
          modelUsed: modelName,
          pass1: pass1Json,
        };
      }

      if (options.isAborted?.()) {
        const abortErr = new Error('Request cancelled');
        abortErr.name = 'AbortError';
        throw abortErr;
      }

      // PASS 2: Clinical Disambiguation & Indian Formulary Normalization
      options.onPhase?.('pass2');
      const pass2Config = {
        ...buildOcrGenerationConfig(
          modelName,
          PRESCRIPTION_RESPONSE_SCHEMA,
          PRESCRIPTION_OCR_SYSTEM_INSTRUCTION
        ),
        abortSignal: AbortSignal.timeout(OCR_PER_MODEL_TIMEOUT_MS),
      };
      const pass2Prompt =
        'Using the image(s) AND this Pass 1 verbatim transcription JSON, disambiguate every line against Indian brands/generics respecting specialty, diagnosis, and dosage form coherence. Apply the Indian shorthand legend and return ONLY the final structured JSON:\n\n' +
        JSON.stringify(pass1Json);

      const pass2Resp = await options.ai.models.generateContent({
        model: modelName,
        contents: {
          parts: [{ text: pass2Prompt }, ...options.imageParts],
        },
        config: pass2Config,
      });

      if (!pass2Resp?.text) {
        throw new Error(`Pass 2 returned empty response from ${modelName}.`);
      }

      return {
        rawJson: pass2Resp.text,
        modelUsed: modelName,
        pass1: pass1Json,
      };
    } catch (err: any) {
      if (err?.name === 'AbortError' || options.isAborted?.()) throw err;
      lastErr = err;
      options.onModelError?.(modelName, err);

      const hasFallback = i + 1 < models.length;
      if (hasFallback && shouldFallbackToFlash(err)) {
        options.onPhase?.('fallback');
        continue;
      }
      throw err;
    }
  }

  throw lastErr || new Error('All Gemini OCR models failed.');
}

export function createTranslationSchema(targetLanguage: string) {
  return {
    type: Type.ARRAY,
    description: 'Array of translated instructions and transliterated medicine names',
    items: {
      type: Type.OBJECT,
      properties: {
        id: { type: Type.STRING, description: 'Exact matching item id from input' },
        translatedText: {
          type: Type.STRING,
          description: `Simple everyday ${targetLanguage} translation preserving all numbers and instructions`,
        },
        transliteratedName: {
          type: Type.STRING,
          description: `Medicine name transliterated into ${targetLanguage} script without translating brand words, or empty string for note-only items`,
        },
      },
      required: ['id', 'translatedText', 'transliteratedName'],
    },
  };
}

export const FOOD_TIMING_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    foodTiming: {
      type: Type.STRING,
      nullable: true,
      description:
        'One of: before_food, after_food, with_food, empty_stomach, bedtime, anytime, or null if unsure',
    },
  },
  required: ['foodTiming'],
};
