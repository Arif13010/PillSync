/**
 * Deterministic TypeScript post-processor for Gemini prescription OCR output.
 * Runs on every parsed prescription BEFORE rendering Review Scan so structured
 * fields stay consistent regardless of LLM drift.
 *
 * Guarantees:
 * 1. Frequency backfill (when all slots === 0 and not PRN) with timingSource: 'inferred'
 * 2. Duration backfill from Indian & English shorthand (for 2 nights, x 5d, x 1/52, 5/7, etc.)
 * 3. Brand-form sanity flag (oral-only drug on topical/soap form OR confidence < 0.70)
 * 4. Natural, form-aware instruction copy (never "1 tablet · Tablet" or "Use 1 dose.")
 * 5. Deduplicated followUpDays integer & followUp.text (never "5 days (5 days)")
 */

import {
  getMedicineFormDef,
  isFoodTimingApplicable,
  isOralForm,
  isTopicalForm,
  normalizeFormId,
  type MedicineFormId,
} from '../config/medicineForms';
import { inferFormFromPrescription } from '../services/formInference';
import type {
  DoseSchedule,
  MedicineCandidate,
  ParsedMedicineItem,
  PrescriptionFollowUp,
  PrescriptionParseResult,
} from '../services/geminiClient';

export type TimingSource = 'explicit' | 'inferred';

export interface NormalizedParsedMedicine extends ParsedMedicineItem {
  timingSource?: TimingSource;
  needsReview?: boolean;
  reviewNote?: string | null;
  naturalInstruction?: string;
}

export interface NormalizedPrescriptionResult extends PrescriptionParseResult {
  followUpDays: number | null;
  medicines: NormalizedParsedMedicine[];
}

/**
 * Curated list of oral-only brand/generic keywords commonly misread by OCR on
 * dermatology/topical/soap prescriptions (e.g. decoding a scabies soap as "Lixofer").
 */
const ORAL_ONLY_DRUG_PATTERNS: Array<{ label: string; pattern: RegExp }> = [
  { label: 'iron supplement', pattern: /\b(lixofer|orofer|dexorange|autrin|livogen|fepol|ferrous|ferric)\b/i },
  { label: 'oral PPI/antacid', pattern: /\b(pantocid|pan-?d|pan\s+40|pantoprazole|rabeprazole|rabekind|omeprazole|omez|esomeprazole|ranitidine|aciloc|rantac)\b/i },
  { label: 'oral antidiabetic', pattern: /\b(metformin|glycomet|glimepiride|amaryl|sitagliptin|januvia|voglibose|empagliflozin)\b/i },
  { label: 'oral antihypertensive', pattern: /\b(amlodipine|amlong|telmisartan|telma|losartan|atenolol|metoprolol|enalapril|ramipril)\b/i },
  { label: 'oral statin', pattern: /\b(atorvastatin|atorva|rosuvastatin|rosuvas|simvastatin)\b/i },
  { label: 'oral thyroid hormone', pattern: /\b(levothyroxine|thyronorm|eltroxin)\b/i },
  { label: 'oral antihistamine', pattern: /\b(levoriz|levocetirizine|cetirizine|cetrizine|montelukast|montair|fexofenadine|allegra|bilastine)\b/i },
  { label: 'oral antibiotic', pattern: /\b(amoxicillin|amoxyclav|augmentin|azithromycin|azee|azithral|cefixime|taxim-?o|doxycycline|ciprofloxacin|ofloxacin|ornidazole|metronidazole)\b/i },
  { label: 'oral antiplatelet/anticoagulant', pattern: /\b(clopidogrel|warfarin|apixaban|rivaroxaban|ecosprin)\b/i },
];

function isTopicalOrNonOralForm(form: MedicineFormId | null): boolean {
  if (!form) return false;
  return isTopicalForm(form) || !isOralForm(form);
}

function cleanPositiveInt(val: unknown): number | null {
  if (typeof val !== 'number' || !Number.isFinite(val)) return null;
  const rounded = Math.round(val);
  return rounded >= 1 && rounded <= 365 ? rounded : null;
}

function scheduleSum(schedule?: DoseSchedule | null): number {
  if (!schedule) return 0;
  return (
    (Number(schedule.morning) || 0) +
    (Number(schedule.afternoon) || 0) +
    (Number(schedule.night) || 0) +
    (Number(schedule.bedtime) || 0)
  );
}

function sanitizeSchedule(schedule?: DoseSchedule | null): {
  morning: number;
  afternoon: number;
  night: number;
  bedtime: number;
} {
  const num = (v: unknown) => {
    const n = typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.round(v * 100) / 100 : 0;
    return n;
  };
  return {
    morning: num(schedule?.morning),
    afternoon: num(schedule?.afternoon),
    night: num(schedule?.night),
    bedtime: num(schedule?.bedtime),
  };
}

function scheduleToCanonicalCode(s: {
  morning: number;
  afternoon: number;
  night: number;
  bedtime: number;
}): string {
  if (s.bedtime > 0) {
    return `${s.morning}-${s.afternoon}-${s.night}-${s.bedtime}`;
  }
  return `${s.morning}-${s.afternoon}-${s.night}`;
}

interface BackfilledFrequency {
  schedule: { morning: number; afternoon: number; night: number; bedtime: number };
  matchedPhrase: string;
}

function inferFrequencyDeterministic(text: string): BackfilledFrequency | null {
  if (!text) return null;

  // 1. Exact numeric dash patterns (most specific first)
  const fourSlot = text.match(/(?:^|[\s(,;:])([0-3](?:\.5)?|½)\s*[-–—]\s*([0-3](?:\.5)?|½)\s*[-–—]\s*([0-3](?:\.5)?|½)\s*[-–—]\s*([0-3](?:\.5)?|½)(?:$|[\s),;:.])/);
  if (fourSlot) {
    const p = (v: string) => (v === '½' ? 0.5 : Number(v));
    return {
      schedule: {
        morning: p(fourSlot[1]),
        afternoon: p(fourSlot[2]),
        night: p(fourSlot[3]),
        bedtime: p(fourSlot[4]),
      },
      matchedPhrase: fourSlot[0].trim(),
    };
  }

  const threeSlot = text.match(/(?:^|[\s(,;:])([0-3oO](?:\.5)?|½)\s*[-–—]+\s*([0-3oO](?:\.5)?|½)\s*[-–—]+\s*([0-3oO](?:\.5)?|½)(?:$|[\s),;:.])/);
  if (threeSlot) {
    const p = (v: string) => {
      if (v === '½') return 0.5;
      if (/^[oO]$/.test(v)) return 0;
      return Number(v);
    };
    const m = p(threeSlot[1]);
    const a = p(threeSlot[2]);
    const n = p(threeSlot[3]);
    if (m + a + n > 0) {
      return {
        schedule: { morning: m, afternoon: a, night: n, bedtime: 0 },
        matchedPhrase: threeSlot[0].trim(),
      };
    }
  }

  // 2. QID / four times
  if (/\b(qid|q\.i\.d\.|four\s+times\s+(?:a\s+day|daily))\b/i.test(text)) {
    const m = text.match(/\b(qid|q\.i\.d\.|four\s+times\s+(?:a\s+day|daily))\b/i)!;
    return {
      schedule: { morning: 1, afternoon: 1, night: 1, bedtime: 1 },
      matchedPhrase: m[0],
    };
  }

  // 3. TDS / thrice / three times
  const tdsMatch = text.match(/\b(tds|t\.d\.s\.|tid|t\.i\.d\.|thrice(?:\s+daily|\s+a\s+day)?|three\s+times\s+(?:a\s+day|daily))\b/i);
  if (tdsMatch) {
    return {
      schedule: { morning: 1, afternoon: 1, night: 1, bedtime: 0 },
      matchedPhrase: tdsMatch[0],
    };
  }

  // 4. BD / twice
  const bdMatch = text.match(/\b(bd|b\.d\.|bid|b\.i\.d\.|twice(?:\s+daily|\s+a\s+day)?|two\s+times\s+(?:a\s+day|daily))\b/i);
  if (bdMatch) {
    return {
      schedule: { morning: 1, afternoon: 0, night: 1, bedtime: 0 },
      matchedPhrase: bdMatch[0],
    };
  }

  // 5. Night / bedtime / HS (checked before generic OD so "OD at night" / "OD HS" -> night: 1)
  const nightMatch = text.match(
    /\b(at\s+night|every\s+night|for\s+\d+\s+nights?|x\s*\d+\s*nights?|tonight|nightly|nights|bedtime|before\s+bed|before\s+sleep|h\.?s\.?|q\.?h\.?s\.?|nocte|after\s+dinner|before\s+dinner)\b/i
  );
  if (nightMatch) {
    return {
      schedule: { morning: 0, afternoon: 0, night: 1, bedtime: 0 },
      matchedPhrase: nightMatch[0],
    };
  }

  // 6. Afternoon
  const afternoonMatch = text.match(/\b(in\s+the\s+afternoon|after\s+lunch|before\s+lunch|at\s+lunch|afternoon|midday|noon)\b/i);
  if (afternoonMatch) {
    return {
      schedule: { morning: 0, afternoon: 1, night: 0, bedtime: 0 },
      matchedPhrase: afternoonMatch[0],
    };
  }

  // 7. Morning / once daily / OD
  const morningMatch = text.match(
    /\b(once\s+daily|once\s+a\s+day|o\.?d\.?|q\.?d\.?|in\s+the\s+morning|every\s+morning|after\s+breakfast|before\s+breakfast|empty\s+stomach|on\s+waking|mane|morning)\b/i
  );
  if (morningMatch) {
    return {
      schedule: { morning: 1, afternoon: 0, night: 0, bedtime: 0 },
      matchedPhrase: morningMatch[0],
    };
  }

  return null;
}

export function extractDurationDaysDeterministic(text: string): {
  days: number | null;
  unit: 'night' | 'day' | null;
} {
  if (!text) return { days: null, unit: null };

  // Indian fractional shorthands: x 1/52 (weeks), x 2/12 (months), x 5/7 (days)
  const wkFrac = text.match(/(?:x|for)?\s*(\d{1,2})\s*\/\s*52\b/i);
  if (wkFrac) {
    const val = cleanPositiveInt(parseInt(wkFrac[1], 10) * 7);
    if (val) return { days: val, unit: 'day' };
  }

  const moFrac = text.match(/(?:x|for)?\s*(\d{1,2})\s*\/\s*12\b/i);
  if (moFrac) {
    const val = cleanPositiveInt(parseInt(moFrac[1], 10) * 30);
    if (val) return { days: val, unit: 'day' };
  }

  const dayFrac = text.match(/(?:x|for)?\s*(\d{1,3})\s*\/\s*7\b/i);
  if (dayFrac) {
    const val = cleanPositiveInt(parseInt(dayFrac[1], 10));
    if (val) return { days: val, unit: 'day' };
  }

  // English / clinical phrases
  const nightsMatch = text.match(/\b(?:for\s+|x\s*)?(\d{1,3})\s*nights?\b/i);
  if (nightsMatch) {
    const val = cleanPositiveInt(parseInt(nightsMatch[1], 10));
    if (val) return { days: val, unit: 'night' };
  }

  const weeksMatch = text.match(/\b(?:for\s+|x\s*)?(\d{1,2})\s*(?:weeks?|wks?)\b/i);
  if (weeksMatch) {
    const val = cleanPositiveInt(parseInt(weeksMatch[1], 10) * 7);
    if (val) return { days: val, unit: 'day' };
  }

  const monthsMatch = text.match(/\b(?:for\s+|x\s*)?(\d{1,2})\s*(?:months?|mos?)\b/i);
  if (monthsMatch) {
    const val = cleanPositiveInt(parseInt(monthsMatch[1], 10) * 30);
    if (val) return { days: val, unit: 'day' };
  }

  const daysMatch = text.match(/\b(?:for\s+|x\s*)?(\d{1,3})\s*(?:days?|d)\b/i);
  if (daysMatch) {
    const val = cleanPositiveInt(parseInt(daysMatch[1], 10));
    if (val) return { days: val, unit: 'day' };
  }

  return { days: null, unit: null };
}

/**
 * Expands Indian anatomy shorthand ("UL", "LL", "B/L", "R/L", "Back / UL")
 * into readable plain English phrases.
 */
export function expandAnatomyPhrase(raw?: string | null): string {
  const cleaned = (raw || '').trim();
  if (!cleaned) return 'affected area';

  const normalized = cleaned.replace(/_/g, ' ').trim();
  const lower = normalized.toLowerCase();
  if (lower === 'affected area' || lower === 'affected') return 'affected area';

  // Split slashes / commas / plus signs like "Back / UL" -> ["Back", "UL"]
  const parts = normalized
    .split(/\s*[\/,&+]\s*/)
    .map((p) => p.trim())
    .filter(Boolean)
    .map((part) => {
      if (/^u\.?l\.?$/i.test(part)) return 'upper limb';
      if (/^l\.?l\.?$/i.test(part)) return 'lower limb';
      if (/^b\/?l$/i.test(part)) return 'both sides';
      if (/^r\/?l$/i.test(part)) return 'right/left side';
      return part.toLowerCase();
    });

  if (parts.length === 0) return 'affected area';
  if (parts.length === 1) return parts[0];
  if (parts.length === 2) return `${parts[0]} and ${parts[1]}`;
  return `${parts.slice(0, -1).join(', ')}, and ${parts[parts.length - 1]}`;
}

function buildTimingPhrase(schedule: {
  morning: number;
  afternoon: number;
  night: number;
  bedtime: number;
}): string {
  const active: string[] = [];
  if (schedule.morning > 0) active.push('in the morning');
  if (schedule.afternoon > 0) active.push('in the afternoon');
  if (schedule.night > 0) active.push('at night');
  if (schedule.bedtime > 0) active.push('at bedtime');
  if (active.length === 0) return '';
  if (active.length === 1) return active[0];
  if (active.length === 2) return `${active[0]} and ${active[1]}`;
  return `${active.slice(0, -1).join(', ')}, and ${active[active.length - 1]}`;
}

function stripRedundantFormSuffix(text: string): string {
  return text
    .replace(/\b(tablet|capsule|syrup|lotion|cream|ointment|gel|soap|shampoo|drops|inhaler|injection)\s*[·•-]\s*\1\b/gi, '$1')
    .replace(/(\b\d+(?:\.\d+)?\s+(?:tablet|capsule|drop|puff|sachet|patch|injection)s?)\s*[·•]\s*(?:tablet|capsule|drop|puff|sachet|patch|injection)s?\b/gi, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

function isRoboticOneDose(text?: string | null): boolean {
  if (!text) return true;
  return /^\s*(?:use\s+|apply\s+|take\s+)?1\s+dose\.?\s*$/i.test(text.trim());
}

function buildNaturalInstruction(params: {
  form: MedicineFormId | null;
  dose: string | null | undefined;
  schedule: { morning: number; afternoon: number; night: number; bedtime: number };
  isPrn: boolean;
  durationDays: number | null;
  durationUnit: 'night' | 'day' | null;
  applicationArea: string | null;
}): string {
  const { form, dose, schedule, isPrn, durationDays, durationUnit, applicationArea } = params;
  const hasSchedule = scheduleSum(schedule) > 0;
  const timingPhrase = buildTimingPhrase(schedule);

  const effectiveUnit =
    durationUnit === 'night' ||
    (durationDays != null &&
      schedule.morning === 0 &&
      schedule.afternoon === 0 &&
      (schedule.night > 0 || schedule.bedtime > 0) &&
      durationUnit !== 'day')
      ? 'night'
      : 'day';
  const durationPhrase =
    durationDays != null
      ? `for ${durationDays} ${effectiveUnit}${durationDays === 1 ? '' : 's'}`
      : '';

  const areaPhrase = expandAnatomyPhrase(applicationArea);

  if (form === 'soap') {
    const parts = [`Wash ${areaPhrase} as directed`];
    if (timingPhrase) parts.push(timingPhrase);
    if (durationPhrase) parts.push(durationPhrase);
    return parts.join(' ');
  }

  if (form && (form === 'lotion' || form === 'cream' || form === 'ointment' || form === 'gel')) {
    const parts = [`Apply a thin layer to ${areaPhrase}`];
    if (timingPhrase) parts.push(timingPhrase);
    if (durationPhrase) parts.push(durationPhrase);
    return parts.join(' ');
  }

  if (form === 'shampoo') {
    const parts = [`Use on ${applicationArea ? areaPhrase : 'scalp'} as directed`];
    if (timingPhrase) parts.push(timingPhrase);
    if (durationPhrase) parts.push(durationPhrase);
    return parts.join(' ');
  }

  if (!hasSchedule && !isPrn) {
    return 'Pick when to take this';
  }

  const formDef = form ? getMedicineFormDef(form) : null;
  const cleanDose =
    dose && !isRoboticOneDose(dose)
      ? stripRedundantFormSuffix(dose)
      : formDef
      ? form === 'tablet'
        ? '1 tablet'
        : form === 'capsule'
        ? '1 capsule'
        : form === 'syrup' || form === 'suspension'
        ? '5 ml'
        : formDef.dosePlaceholder
      : '';

  const verb = formDef?.verb || 'Take';
  if (isPrn && !hasSchedule) {
    return cleanDose ? `${verb} ${cleanDose} when needed` : 'Use only when needed';
  }

  const parts = [cleanDose ? `${verb} ${cleanDose}` : `${verb}`];
  if (timingPhrase) parts.push(timingPhrase);
  if (durationPhrase) parts.push(durationPhrase);
  return stripRedundantFormSuffix(parts.join(' '));
}

export function normalizeFollowUp(followUp?: PrescriptionFollowUp | null): {
  followUp: PrescriptionFollowUp | null;
  followUpDays: number | null;
} {
  if (!followUp) {
    return { followUp: null, followUpDays: null };
  }

  const rawText = typeof followUp.text === 'string' ? followUp.text.trim() : '';
  let days = cleanPositiveInt(followUp.days);

  if (days === null && rawText) {
    days = extractDurationDaysDeterministic(rawText).days;
  }

  if (!rawText && days === null) {
    return { followUp: null, followUpDays: null };
  }

  // Strip duplicate parenthetical day counts like "5 days (5 days)" or "Review after 5 days (5 days)"
  let cleanText = rawText
    .replace(/(\b\d{1,3}\s*days?\b)\s*\(\s*\1\s*\)/gi, '$1')
    .replace(/\s*\(\s*(\d{1,3})\s*days?\s*\)\s*$/i, (full, numStr) => {
      const n = parseInt(numStr, 10);
      if (days !== null && n === days && new RegExp(`\\b${n}\\s*days?\\b`, 'i').test(rawText.slice(0, rawText.length - full.length))) {
        return '';
      }
      return full;
    })
    .replace(/\s+/g, ' ')
    .trim();

  if (!cleanText && days !== null) {
    cleanText = `${days} day${days === 1 ? '' : 's'}`;
  }

  return {
    followUp: {
      text: cleanText || null,
      days,
    },
    followUpDays: days,
  };
}

/**
 * Pure deterministic post-processor for any PrescriptionParseResult.
 * Safe to run repeatedly (idempotent).
 */
export function normalizeParsedPrescription(
  data: PrescriptionParseResult
): NormalizedPrescriptionResult {
  if (typeof data.isPrescription !== 'boolean' || !Array.isArray(data.medicines)) {
    throw new Error('Transcription validation failed: incomplete prescription structure.');
  }

  const warnings = Array.isArray(data.warnings) ? [...data.warnings] : [];
  const complaints = Array.isArray(data.complaints) ? [...data.complaints] : [];
  const { followUp, followUpDays } = normalizeFollowUp(data.followUp);

  const medicines: NormalizedParsedMedicine[] = data.medicines.map((rawMed: any) => {
    const inferred = inferFormFromPrescription({
      name: rawMed.name || rawMed.bestGuess,
      genericName: rawMed.genericName,
      rawText: rawMed.rawHandwritingText || rawMed.rawText,
      instructions: rawMed.instructions || rawMed.specialInstructions,
      dose: rawMed.dose,
      route: rawMed.route,
      modelForm: rawMed.form,
    });

    const form: MedicineFormId | null = normalizeFormId(inferred.form);
    const flags = Array.isArray(rawMed.flags) ? [...rawMed.flags] : [];
    if (inferred.markerFlag && !flags.includes(inferred.markerFlag)) {
      flags.push(inferred.markerFlag);
    }

    const safeConf =
      typeof rawMed.confidence === 'number' && Number.isFinite(rawMed.confidence)
        ? Math.max(0, Math.min(1, rawMed.confidence))
        : 0.5;

    const isPrn = Boolean(rawMed.isPrn ?? rawMed.asNeeded);

    // Build initial structured schedule from either doseSchedule or frequency object
    const freqObj =
      rawMed.frequency && typeof rawMed.frequency === 'object' && !Array.isArray(rawMed.frequency)
        ? rawMed.frequency
        : null;
    let schedule = sanitizeSchedule(
      rawMed.doseSchedule && typeof rawMed.doseSchedule === 'object' ? rawMed.doseSchedule : freqObj
    );
    let timingSource: TimingSource | undefined =
      scheduleSum(schedule) > 0
        ? rawMed.timingSource === 'inferred'
          ? 'inferred'
          : 'explicit'
        : undefined;

    const specialInstructions =
      typeof rawMed.specialInstructions === 'string' ? rawMed.specialInstructions : '';
    const scanText = [
      rawMed.rawTimingShorthand || '',
      rawMed.frequencyCode || '',
      typeof rawMed.frequency === 'string' ? rawMed.frequency : '',
      rawMed.frequencyPlain || '',
      rawMed.dose || '',
      rawMed.instructions || '',
      specialInstructions,
      rawMed.durationText || '',
      rawMed.rawHandwritingText || '',
      rawMed.rawText || '',
    ]
      .filter(Boolean)
      .join(' · ');

    // 1. Frequency Backfill
    let inferredFreqCode: string | null = null;
    if (scheduleSum(schedule) === 0 && !isPrn) {
      const backfilled = inferFrequencyDeterministic(scanText);
      if (backfilled) {
        schedule = backfilled.schedule;
        timingSource = 'inferred';
        inferredFreqCode = scheduleToCanonicalCode(schedule);
      }
    }

    // 2. Duration Backfill
    const extractedDuration = extractDurationDaysDeterministic(
      [
        rawMed.durationText || '',
        rawMed.rawTimingShorthand || '',
        rawMed.instructions || '',
        specialInstructions,
        rawMed.dose || '',
        rawMed.rawHandwritingText || '',
        rawMed.rawText || '',
      ]
        .filter(Boolean)
        .join(' · ')
    );
    const existingDays = cleanPositiveInt(rawMed.durationDays);
    const durationDays = existingDays ?? extractedDuration.days ?? null;
    const durationUnit = extractedDuration.unit;

    // Application area (prefer explicit rawMed.applicationArea over generic "affected_area" fallback)
    const explicitArea =
      typeof rawMed.applicationArea === 'string' && rawMed.applicationArea.trim()
        ? rawMed.applicationArea.trim()
        : null;
    const rawArea =
      explicitArea && !/^affected[_\s]*area$/i.test(explicitArea)
        ? explicitArea
        : inferred.inferredArea || explicitArea || null;

    // 3. Brand-Form Sanity Flag
    const resolvedName =
      typeof rawMed.name === 'string' && rawMed.name.trim()
        ? rawMed.name.trim()
        : safeConf >= 0.35 && typeof rawMed.bestGuess === 'string' && rawMed.bestGuess.trim()
        ? rawMed.bestGuess.trim()
        : null;

    let needsReview = Boolean(rawMed.needsReview);
    let reviewNote: string | null =
      typeof rawMed.reviewNote === 'string' && rawMed.reviewNote.trim()
        ? rawMed.reviewNote.trim()
        : null;

    const oralOnlyHit =
      resolvedName && isTopicalOrNonOralForm(form)
        ? ORAL_ONLY_DRUG_PATTERNS.find((entry) => entry.pattern.test(resolvedName))
        : undefined;

    if (oralOnlyHit) {
      needsReview = true;
      const formLabel = form ? getMedicineFormDef(form)?.label.en || form : 'topical';
      reviewNote = `"${resolvedName}" looks like an ${oralOnlyHit.label}, not a ${formLabel.toLowerCase()}. Double-check against the cropped line.`;
      if (!flags.includes('name_uncertain')) flags.push('name_uncertain');
    } else if (safeConf < 0.7) {
      needsReview = true;
      reviewNote = 'Double-check this name against the cropped line — handwriting is faint';
      if (safeConf < 0.6 && !flags.includes('name_uncertain')) {
        flags.push('name_uncertain');
      }
    }

    // 4. Natural Instruction Generator + Food Timing
    const rawFoodTiming = rawMed.foodTiming || rawMed.timing || null;
    const nonOral = form ? !isFoodTimingApplicable(form) : false;
    const resolvedTiming =
      nonOral || rawFoodTiming === 'not_related' ? 'unspecified' : rawFoodTiming;
    const resolvedFoodTiming = nonOral ? 'not_related' : rawFoodTiming;

    // Never leave robotic "Use 1 dose." on soaps, creams, lotions, ointments, or gels
    let normalizedDose: string | null =
      typeof rawMed.dose === 'string' && rawMed.dose.trim()
        ? stripRedundantFormSuffix(rawMed.dose)
        : null;
    if (form === 'soap' && isRoboticOneDose(normalizedDose)) {
      normalizedDose = 'Wash affected area as directed';
    } else if (
      form &&
      (form === 'lotion' || form === 'cream' || form === 'ointment' || form === 'gel') &&
      isRoboticOneDose(normalizedDose)
    ) {
      normalizedDose = 'Apply a thin layer';
    }

    const naturalInstruction = buildNaturalInstruction({
      form,
      dose: normalizedDose,
      schedule,
      isPrn,
      durationDays,
      durationUnit,
      applicationArea: rawArea,
    });

    const rawInstructions =
      typeof rawMed.instructions === 'string' ? rawMed.instructions.trim() : '';
    const cleanedInstructions =
      !rawInstructions ||
      isRoboticOneDose(rawInstructions) ||
      (form === 'soap' && /\b1\s*dose\b/i.test(rawInstructions))
        ? naturalInstruction
        : stripRedundantFormSuffix(rawInstructions);

    // Candidates normalization (keep up to 3)
    const candidates: MedicineCandidate[] = Array.isArray(rawMed.candidates)
      ? rawMed.candidates
          .filter((c: any) => c && typeof c.name === 'string' && c.name.trim())
          .slice(0, 3)
          .map((c: any) => ({
            name: c.name.trim(),
            generic: typeof c.generic === 'string' ? c.generic.trim() : '',
            reason: typeof c.reason === 'string' ? c.reason.trim() : '',
          }))
      : [];

    const freqString =
      typeof rawMed.frequency === 'string' && rawMed.frequency.trim()
        ? rawMed.frequency.trim()
        : rawMed.frequencyCode || inferredFreqCode || rawMed.rawTimingShorthand || null;

    const durationText =
      typeof rawMed.durationText === 'string' && rawMed.durationText.trim()
        ? rawMed.durationText.trim()
        : durationDays !== null
        ? `${durationDays} ${
            durationUnit === 'night' ||
            (schedule.morning === 0 &&
              schedule.afternoon === 0 &&
              (schedule.night > 0 || schedule.bedtime > 0) &&
              durationUnit !== 'day')
              ? `night${durationDays === 1 ? '' : 's'}`
              : `day${durationDays === 1 ? '' : 's'}`
          }`
        : null;

    return {
      ...rawMed,
      rawText: rawMed.rawText || rawMed.rawHandwritingText || '',
      rawHandwritingText: rawMed.rawHandwritingText || rawMed.rawText || '',
      rawTimingShorthand: rawMed.rawTimingShorthand || rawMed.frequencyCode || null,
      box_2d: Array.isArray(rawMed.box_2d) && rawMed.box_2d.length === 4 ? rawMed.box_2d : null,
      name: resolvedName,
      bestGuess:
        typeof rawMed.bestGuess === 'string' && rawMed.bestGuess.trim()
          ? rawMed.bestGuess.trim()
          : safeConf >= 0.35
          ? resolvedName
          : null,
      candidates,
      form,
      applicationArea: rawArea,
      formCorrected: Boolean(inferred.formCorrected || rawMed.formCorrected),
      isAmbiguousForm: Boolean(inferred.isAmbiguousForm || rawMed.isAmbiguousForm),
      dose: normalizedDose,
      doseSchedule: schedule,
      frequency: freqString,
      frequencyCode: rawMed.frequencyCode || inferredFreqCode || null,
      timingSource,
      foodTiming: resolvedFoodTiming,
      timing: resolvedTiming,
      durationDays,
      durationText,
      instructions: cleanedInstructions,
      naturalInstruction,
      flags,
      nameCorrected: Boolean(rawMed.nameCorrected),
      isPrn,
      asNeeded: isPrn,
      illegible: Boolean(rawMed.illegible),
      confidence: safeConf,
      needsReview,
      reviewNote,
    };
  });

  return {
    ...data,
    warnings,
    complaints,
    followUp,
    followUpDays,
    medicines,
  };
}
