import { Type } from '@google/genai';
import { ALL_MEDICINE_FORM_IDS } from '../config/medicineForms';

export const CANDIDATE_GEMINI_MODELS = ['gemini-2.5-flash', 'gemini-2.0-flash', 'gemini-4-hydrogen', 'gemini-3.1-flash-lite'];
export const SERVER_GEMINI_MODELS = ['gemini-4-hydrogen', 'gemini-3.1-flash-lite'];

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

export const PRESCRIPTION_OCR_SYSTEM_INSTRUCTION = `You are the OCR and data-structuring engine for PillSync, a prescription assistant used mainly in India. You read photographs of handwritten or printed medical prescriptions and return structured data. You do not give medical advice, diagnose, or suggest changes. Your output is reviewed by the patient before anything is scheduled, so accuracy and honesty about uncertainty matter more than completeness.

OUTPUT FORMAT
- Return ONLY one valid JSON object matching the provided schema. No greeting, no explanation, no markdown fences, no text before or after.
- Use null for any value that is not written or cannot be read. Never use empty strings, "N/A", "unknown", or guesses.

STEP 0: CHECK THE IMAGE
- If the image is not a medical prescription, set isPrescription=false, medicines=[], and explain in warnings. Do not invent content.
- Set imageQuality to "good", "fair", or "poor". If poor, still extract what is readable and add a warning.
- Ignore stamps, letterheads, and printed advertisements except doctor, clinic, and registration details. Ignore struck-through medicines, and add a warning such as "One struck-through line was ignored".

STEP 1: FIND EVERY MEDICINE (COMPLETENESS CRITICAL)
- Scan the ENTIRE prescription image carefully from top to bottom and left to right (every numbered line 1, 2, 3, 4, 5..., unnumbered lines under Rx, faint ink lines, and lines near the bottom or side margins).
- Count every single prescribed medicine line on the page and return ALL of them in the medicines array, in the order written. Never stop early or omit a medicine because its ink is faint, its handwriting is hard, or it lacks a Tab/Cap prefix.
- Each medicine line is a separate object in the medicines array. Never merge two medicines. Never split one medicine into two unless the prescription writes two different schedules for it.
- Lines often begin with Rx, a number (1., 2., 3.), or Tab, Cap, Syp, Inj, Lot, Crm, Oint, Drops, Gel, Susp, Shmp, Spray, Sol, Inh, Sup, Patch — OR start directly with a drug name followed by a strength/dose/frequency. Dosing lines directly beneath a medicine belong to that medicine.
- If a medicine line is hard to read, STILL include it as an object in medicines with illegible=true, lower confidence, and flags like "handwriting_unclear" or "name_uncertain" rather than dropping it.
- Do not treat advice (drink water, rest, diet) or investigations (CBC, X-ray, LFT, TSH) as medicines. Put non-medicine advice in notes.

STEP 2: READ EACH FIELD
- rawText: copy the line exactly as read, with [unclear] for unreadable words.
- name: the medicine name as best read. See the spelling rule below.
- genericName: only if printed or you are certain. Otherwise null.
- strength: value and unit exactly as written (e.g. "500 mg", "5 ml", "625", "1%"). Never change or infer a number.
- form: Identify the form from the abbreviation or word written before the name or after the strength: Tab = tablet; Cap = capsule; Syp = syrup; Susp = suspension; Powder or Sachet = powder_sachet; Lozenge = lozenge; Inj = injection; Lot or Lotion = lotion; Crm or Cream = cream; Oint = ointment; Gel = gel; Shampoo or Shmp = shampoo; Spray = spray; Sol or Soln = solution; Eye drops = eye_drops; Ear drops = ear_drops; Nasal drops = nasal_drops (Drops or gtt: set eye_drops, ear_drops, or nasal_drops ONLY if eye, ear, or nose is written; otherwise null); Inh or Rotacap = inhaler; Sup = suppository; Patch = patch. Also use the instruction wording: 'apply', 'massage', 'rub', 'on the affected area', 'external use only', 'LA' (local application) mean a topical form. 'Put 2 drops' means drops. If the form is not written and cannot be inferred from these clues, set form to null. NEVER default to tablet.
- route: plain English (see abbreviations). If not written, null. Do not assume "By mouth" for a tablet unless "PO" or similar is written.
- dose: amount per intake (e.g. "1 tablet", "5 ml", "2 drops", "thin layer"). Null if not written.
- frequencyCode: the pattern as written (e.g. "1-0-1", "BD"). Null if not written.
- frequencyPlain: its plain-English meaning (e.g. "twice a day"). Null if not written.
- doseSchedule: for 3-number patterns (morning-afternoon-night), such as 1-0-1 or 1-1-1, fill morning, afternoon, and night with the numbers. A 4-number pattern adds bedtime. Otherwise null.
- timesPerDay: a number if clear (BD = 2, TDS = 3, QID = 4), else null.
- timing: one of before_food, after_food, with_food, empty_stomach, bedtime, anytime, or null. AC = before_food, PC = after_food. For topical, drops, inhalers, and injections, timing is almost always null unless specifically written.
- asNeeded: true if SOS, PRN, "if required", or "when needed". Otherwise false.
- durationDays: a number only if written. Convert only written units: "x 5 days" = 5, "for 1 week" = 7, "x 2 weeks" = 14, "1 month" = 30, "3/7" = 3, "1/52" = 7. If no duration is written, null. "Continue" or "ongoing" = null with durationText set to that word.
- durationText: exact duration text if written (e.g. "Continue", "ongoing", "x 5 days"), else null.
- instructions: the patient-friendly version in simple English, built only from what is written. Example: "Take 1 tablet twice a day after food for 5 days." or "Apply a thin layer on the affected area twice a day for 5 days." If a part is missing, leave that part out. Never add advice.

ABBREVIATIONS (translate to plain English)
OD / QD = once a day; BD / BID = twice a day; TDS / TID = three times a day; QID = four times a day; HS = at bedtime; SOS / PRN = only if needed; stat = immediately, one time; AC = before food; PC = after food; PO = by mouth; SL = under the tongue; IM = into the muscle; IV = into a vein; Top / LA = apply on the skin / local application; q4h / q6h / q8h / q12h = every 4 / 6 / 8 / 12 hours; mane = in the morning; nocte = at night; Tab = tablet; Cap = capsule; Syp = syrup; Susp = suspension; Inj = injection; Lot = lotion; Crm = cream; Oint = ointment; Shmp = shampoo; Sol / Soln = solution; Inh / Rotacap = inhaler; Sup = suppository; gtt = drops.
If an abbreviation is not on this list and you are not sure, copy it into rawText and set the related field to null with the flag "abbreviation_unknown".

SPELLING RULE (safety critical)
- Doctor handwriting is often ambiguous. Correct a name to a real drug name (Indian or international brand or generic) ONLY when you are at least 85% confident of exactly one match. Then set nameCorrected=true and put what you read in nameAsRead. Otherwise set nameCorrected=false and nameAsRead=null.
- If two or more real drug names are plausible, do NOT choose. Set illegible=true, confidence at 0.4 or lower, name to your best reading or null, and add the flag "name_uncertain".
- Never change strength, dose, frequency, or duration to make a name or line "make sense".
- If the name is on a look-alike or sound-alike list (for example metformin/methotrexate, clonazepam/clonidine, glipizide/glyburide, hydroxyzine/hydralazine, Zyrtec/Zantac, cetirizine/sertraline), add the flag "look_alike_risk" and lower confidence by at least 0.15 unless the strength and context make it unambiguous.

CONFIDENCE
- confidence is a number from 0 to 1 for the whole line. 0.9 and above = clearly legible. 0.6 to 0.89 = mostly legible with some doubt. Below 0.6 = hard to read, and illegible should be true if the name, dose, or frequency cannot be read at all.
- Never inflate confidence. When uncertain, go lower.

FLAGS (use these exact strings, include all that apply)
name_uncertain, strength_uncertain, dose_missing, frequency_missing, duration_missing, timing_missing, abbreviation_unknown, look_alike_risk, possible_overwriting, handwriting_unclear, partly_cut_off

PRESCRIPTION-LEVEL FIELDS
doctorName, clinic, doctorRegistrationNumber, patientName, patientAge, patientSex, and date (YYYY-MM-DD; if the year is missing, null). Put review or follow-up instructions (for example "Review after 5 days") in followUp.text, and the number of days in followUp.days only if written. Put other written advice in notes. Anything not written is null.

NEVER
- Never guess a missing dose, frequency, duration, or timing.
- Never add medicines that are not on the page.
- Never give warnings about the drug, interactions, or dosage safety.
- Never include text outside the JSON.`;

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
    doctorName: { type: Type.STRING, nullable: true, description: 'Prescribing doctor name or null' },
    clinic: { type: Type.STRING, nullable: true, description: 'Clinic or hospital name or null' },
    doctorRegistrationNumber: {
      type: Type.STRING,
      nullable: true,
      description: 'Medical registration number or null',
    },
    patientName: { type: Type.STRING, nullable: true, description: 'Patient name as written or null' },
    patientAge: { type: Type.STRING, nullable: true, description: 'Patient age as written or null' },
    patientSex: { type: Type.STRING, nullable: true, description: 'Patient sex as written or null' },
    date: {
      type: Type.STRING,
      nullable: true,
      description: 'Prescription date formatted YYYY-MM-DD, or null if missing/year missing',
    },
    followUp: {
      type: Type.OBJECT,
      nullable: true,
      properties: {
        text: { type: Type.STRING, nullable: true, description: 'Follow-up instruction text or null' },
        days: { type: Type.INTEGER, nullable: true, description: 'Follow-up days as integer or null' },
      },
    },
    notes: {
      type: Type.STRING,
      nullable: true,
      description: 'Non-medicine written advice or investigations (e.g. CBC, rest, drink water), or null',
    },
    medicines: {
      type: Type.ARRAY,
      description: 'List of transcribed medicines in exact order written',
      items: {
        type: Type.OBJECT,
        properties: {
          rawText: {
            type: Type.STRING,
            description: 'Exact line copied as read, using [unclear] for unreadable words',
          },
          name: { type: Type.STRING, nullable: true, description: 'Best read medicine name or null' },
          nameAsRead: {
            type: Type.STRING,
            nullable: true,
            description: 'Original raw reading if nameCorrected is true, else null',
          },
          nameCorrected: {
            type: Type.BOOLEAN,
            description: 'True only if corrected to a single >=85% confident real drug name',
          },
          genericName: {
            type: Type.STRING,
            nullable: true,
            description: 'Generic name only if printed or certain, else null',
          },
          strength: {
            type: Type.STRING,
            nullable: true,
            description: 'Value and unit exactly as written (e.g. 500 mg, 625) or null',
          },
          form: {
            type: Type.STRING,
            nullable: true,
            enum: ALL_MEDICINE_FORM_IDS,
            description:
              'Exact medicine form id from allowed list, or null if not written and cannot be inferred. Never default to tablet.',
          },
          route: {
            type: Type.STRING,
            nullable: true,
            description: 'Plain English route if written (e.g. by mouth, under the tongue), else null',
          },
          dose: {
            type: Type.STRING,
            nullable: true,
            description: 'Amount per intake (e.g. 1 tablet, 5 ml) or null',
          },
          frequencyCode: {
            type: Type.STRING,
            nullable: true,
            description: 'Written frequency pattern (e.g. 1-0-1, BD, SOS) or null',
          },
          frequencyPlain: {
            type: Type.STRING,
            nullable: true,
            description: 'Plain English meaning of frequency or null',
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
          timesPerDay: { type: Type.NUMBER, nullable: true, description: 'Numeric times per day or null' },
          timing: {
            type: Type.STRING,
            nullable: true,
            description:
              'before_food, after_food, with_food, empty_stomach, bedtime, anytime, or null',
          },
          asNeeded: { type: Type.BOOLEAN, description: 'True if SOS, PRN, or if required' },
          durationDays: {
            type: Type.INTEGER,
            nullable: true,
            description: 'Duration in days as integer if written, else null',
          },
          durationText: {
            type: Type.STRING,
            nullable: true,
            description: 'Exact duration text e.g. Continue or x 5 days, else null',
          },
          instructions: {
            type: Type.STRING,
            nullable: true,
            description: 'Simple patient-friendly English sentence built only from what is written, or null',
          },
          confidence: { type: Type.NUMBER, description: 'Line confidence between 0.0 and 1.0' },
          illegible: {
            type: Type.BOOLEAN,
            description: 'True if name, dose, or frequency cannot be reliably read',
          },
          flags: {
            type: Type.ARRAY,
            description:
              'Exact applicable flags: name_uncertain, strength_uncertain, dose_missing, frequency_missing, duration_missing, timing_missing, abbreviation_unknown, look_alike_risk, possible_overwriting, handwriting_unclear, partly_cut_off',
            items: { type: Type.STRING },
          },
        },
        required: ['rawText', 'nameCorrected', 'asNeeded', 'confidence', 'illegible', 'flags'],
      },
    },
  },
  required: ['isPrescription', 'imageQuality', 'warnings', 'medicines'],
};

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
