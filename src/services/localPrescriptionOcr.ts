/**
 * Zero-key On-Device Prescription OCR & Indian Rx Line Parser.
 * Uses tesseract.js locally when no Gemini API key or PillSync backend server is configured,
 * and parses Indian prescription shorthand (Tab/Cap/Syp, 1-0-1, OD/BD/TDS, AC/PC, x 5 days).
 */
import { DRUG_TIMING_REFERENCE } from '../data/drugTimingReference';
import { inferFormFromPrescription } from './formInference';
import type { ParsedMedicineItem, PrescriptionParseResult } from './geminiClient';
import { ImageAnalysisService } from './imageAnalysis';

const FORM_PREFIX_RE =
  /^(?:\d+[.)]\s*)?(Tab\.?|Tablet|Cap\.?|Capsule|Syp\.?|Syrup|Susp\.?|Suspension|Inj\.?|Injection|Oint\.?|Ointment|Crm\.?|Cream|Gel|Lot\.?|Lotion|Drops?|Gtt\.?|Eye\s*drops|Ear\s*drops|Nasal\s*drops|Inh\.?|Rotacap|Spray|Soln?\.?|Powder|Sachet|Sup\.?|Patch)\b[\s:.-]*/i;

const FREQUENCY_PATTERNS: Array<{
  re: RegExp;
  code: string;
  plain: string;
  timesPerDay: number | null;
  schedule?: { morning: number; afternoon: number; night: number; bedtime?: number };
  asNeeded?: boolean;
}> = [
  { re: /\b(\d)\s*[-–/]\s*(\d)\s*[-–/]\s*(\d)\s*[-–/]\s*(\d)\b/, code: '', plain: '', timesPerDay: null },
  { re: /\b(\d)\s*[-–/]\s*(\d)\s*[-–/]\s*(\d)\b/, code: '', plain: '', timesPerDay: null },
  { re: /\b(?:BD|BID)\b/i, code: 'BD', plain: 'twice a day', timesPerDay: 2, schedule: { morning: 1, afternoon: 0, night: 1 } },
  { re: /\b(?:TDS|TID)\b/i, code: 'TDS', plain: 'three times a day', timesPerDay: 3, schedule: { morning: 1, afternoon: 1, night: 1 } },
  { re: /\bQID\b/i, code: 'QID', plain: 'four times a day', timesPerDay: 4, schedule: { morning: 1, afternoon: 1, night: 1, bedtime: 1 } },
  { re: /\b(?:OD|QD)\b/i, code: 'OD', plain: 'once a day', timesPerDay: 1, schedule: { morning: 1, afternoon: 0, night: 0 } },
  { re: /\bHS\b/i, code: 'HS', plain: 'at bedtime', timesPerDay: 1, schedule: { morning: 0, afternoon: 0, night: 0, bedtime: 1 } },
  { re: /\b(?:SOS|PRN)\b/i, code: 'SOS', plain: 'only if needed', timesPerDay: null, asNeeded: true },
];

function extractDurationDays(line: string): { days: number | null; text: string | null } {
  const daysMatch = line.match(/(?:x|for)?\s*(\d{1,3})\s*(?:days?|d)\b/i);
  if (daysMatch) {
    const days = parseInt(daysMatch[1], 10);
    return { days: days > 0 && days <= 365 ? days : null, text: daysMatch[0].trim() };
  }
  const slashDays = line.match(/\b(\d{1,2})\s*\/\s*7\b/);
  if (slashDays) {
    return { days: parseInt(slashDays[1], 10), text: slashDays[0] };
  }
  const weekMatch = line.match(/(?:x|for)?\s*(\d{1,2})\s*(?:weeks?|wks?)\b/i);
  if (weekMatch) {
    return { days: parseInt(weekMatch[1], 10) * 7, text: weekMatch[0].trim() };
  }
  const slashWeeks = line.match(/\b(\d{1,2})\s*\/\s*52\b/);
  if (slashWeeks) {
    return { days: parseInt(slashWeeks[1], 10) * 7, text: slashWeeks[0] };
  }
  const monthMatch = line.match(/(?:x|for)?\s*(\d{1,2})\s*(?:months?|mos?)\b/i);
  if (monthMatch) {
    return { days: parseInt(monthMatch[1], 10) * 30, text: monthMatch[0].trim() };
  }
  if (/\b(?:continue|ongoing)\b/i.test(line)) {
    return { days: null, text: 'Continue' };
  }
  return { days: null, text: null };
}

function extractTiming(line: string): string | null {
  if (/\b(?:empty\s*stomach|before\s*breakfast)\b/i.test(line)) return 'empty_stomach';
  if (/\b(?:AC|before\s*(?:food|meal|meals))\b/i.test(line)) return 'before_food';
  if (/\b(?:PC|after\s*(?:food|meal|meals))\b/i.test(line)) return 'after_food';
  if (/\bwith\s*(?:food|meal|meals)\b/i.test(line)) return 'with_food';
  if (/\b(?:bedtime|at\s*night|HS)\b/i.test(line)) return 'bedtime';
  return null;
}

function matchKnownDrugAlias(text: string): { name: string; genericName: string } | null {
  const lower = text.toLowerCase();
  for (const entry of DRUG_TIMING_REFERENCE) {
    for (const alias of entry.brandAliases) {
      const escaped = alias.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      if (new RegExp(`\\b${escaped}\\b`, 'i').test(lower)) {
        return { name: alias.replace(/\b\w/g, (c) => c.toUpperCase()), genericName: entry.genericName };
      }
    }
  }
  return null;
}

const HEADER_NOISE_RE =
  /\b(?:reg\.?\s*no|mbbs|md|ms|dvd|dnb|bams|bhms|bds|age\s*[:/-]|sex\s*[:/-]|patient|date\s*[:/-]|time\s*[:/-]|phone|mob\.?|mobile|tel|cell|email|www\.|http|address|road|street|lane|colony|nagar|pin\s*code|review\s*after|follow[\s-]*up|signature|stamp|valid\s*for|not\s*valid|opd|ipd|uhid|mr\s*no|complaints?|diagnosis|history|findings|advice|investigations?)\b/i;

function isPlausibleMedicineName(cleanedName: string, knownDrug: boolean): boolean {
  if (knownDrug) return true;
  const trimmed = cleanedName.trim();
  if (trimmed.length < 4) return false;

  const letters = (trimmed.match(/[A-Za-z]/g) || []).length;
  if (letters < 4) return false;
  // Require mostly alphabetic characters (rejects OCR noise like "a g 32 anf NS")
  const nonSpaceLen = trimmed.replace(/\s+/g, '').length;
  if (nonSpaceLen === 0 || letters / nonSpaceLen < 0.6) return false;

  const tokens = trimmed.split(/\s+/).filter(Boolean);
  const singleCharTokens = tokens.filter((t) => t.length === 1).length;
  if (singleCharTokens >= 2) return false;
  if (tokens.length >= 3 && tokens[0].length <= 2 && tokens[1].length <= 2) return false;

  // Must contain at least one drug-like alphabetic word (4+ letters with a vowel)
  const hasRealWord = tokens.some(
    (t) => /^[A-Za-z][A-Za-z-]{3,}$/.test(t) && /[aeiouAEIOU]/.test(t)
  );
  if (!hasRealWord) return false;

  // Reject bare all-caps 2-3 letter abbreviations left over after stripping
  if (/^[A-Z0-9\s-]{2,4}$/.test(trimmed)) return false;

  return true;
}

export function parsePrescriptionText(rawOcrText: string): PrescriptionParseResult {
  const lines = rawOcrText
    .split(/\r?\n/)
    .map((l) => l.replace(/\s+/g, ' ').trim())
    .filter((l) => l.length >= 3);

  let doctorName: string | null = null;
  let clinic: string | null = null;
  const medicines: ParsedMedicineItem[] = [];

  for (const line of lines) {
    if (!doctorName && /\bDr\.?\s+[A-Z][a-z]+/i.test(line)) {
      const m = line.match(/\bDr\.?\s+[A-Za-z.\s]{3,40}/i);
      if (m) doctorName = m[0].replace(/[.,;:\s]+$/, '').trim();
      continue;
    }
    if (!clinic && /\b(?:clinic|hospital|medical\s*centre|medical\s*center|pharmacy|health\s*care|healthcare)\b/i.test(line)) {
      clinic = line.replace(/\s+/g, ' ').trim().slice(0, 80);
      continue;
    }
    if (HEADER_NOISE_RE.test(line)) {
      continue;
    }

    const hasFormPrefix = FORM_PREFIX_RE.test(line);
    const hasNumberedItem = /^\d+[.)]\s+[A-Za-z]{3,}/.test(line);
    const hasStrength = /\b\d+(?:\.\d+)?\s*(?:mg|mcg|g|ml|iu|%)\b/i.test(line);
    const knownDrug = matchKnownDrugAlias(line);
    const hasFreqToken = /\b(?:\d-\d-\d|OD|QD|BD|BID|TDS|TID|QID|HS|SOS|PRN)\b/i.test(line);

    if (!hasFormPrefix && !knownDrug && !hasFreqToken && !(hasNumberedItem && hasStrength)) {
      continue;
    }

    const strengthMatch = line.match(/\b(\d+(?:\.\d+)?\s*(?:mg|mcg|gm|g|ml|iu|%))\b/i);
    const strength = strengthMatch ? strengthMatch[1].replace(/\s+/g, ' ') : null;

    let freqCode: string | null = null;
    let freqPlain: string | null = null;
    let timesPerDay: number | null = null;
    let doseSchedule: ParsedMedicineItem['doseSchedule'] = null;
    let asNeeded = false;

    for (const pat of FREQUENCY_PATTERNS) {
      const m = line.match(pat.re);
      if (m) {
        if (m[1] !== undefined && m[2] !== undefined && m[3] !== undefined) {
          const morning = parseInt(m[1], 10);
          const afternoon = parseInt(m[2], 10);
          const night = parseInt(m[3], 10);
          const bedtime = m[4] !== undefined ? parseInt(m[4], 10) : undefined;
          freqCode = bedtime !== undefined ? `${morning}-${afternoon}-${night}-${bedtime}` : `${morning}-${afternoon}-${night}`;
          timesPerDay = morning + afternoon + night + (bedtime || 0);
          freqPlain = timesPerDay === 1 ? 'once a day' : timesPerDay === 2 ? 'twice a day' : `${timesPerDay} times a day`;
          doseSchedule = { morning, afternoon, night, ...(bedtime !== undefined ? { bedtime } : {}) };
        } else {
          freqCode = pat.code;
          freqPlain = pat.plain;
          timesPerDay = pat.timesPerDay;
          doseSchedule = pat.schedule || null;
          asNeeded = !!pat.asNeeded;
        }
        break;
      }
    }

    const timing = extractTiming(line);
    const duration = extractDurationDays(line);

    // Clean medicine name by stripping form prefix, strength, frequency, timing, duration
    let cleanedName = line
      .replace(FORM_PREFIX_RE, '')
      .replace(/\b\d+(?:\.\d+)?\s*(?:mg|mcg|gm|g|ml|iu|%)\b/gi, '')
      .replace(/\b\d\s*[-–/]\s*\d\s*[-–/]\s*\d(?:\s*[-–/]\s*\d)?\b/g, '')
      .replace(/\b(?:OD|QD|BD|BID|TDS|TID|QID|HS|SOS|PRN|AC|PC)\b/gi, '')
      .replace(/(?:x|for)?\s*\d{1,3}\s*(?:days?|weeks?|wks?|months?|mos?|d)\b/gi, '')
      .replace(/\b\d{1,2}\s*\/\s*(?:7|52)\b/g, '')
      .replace(/[^A-Za-z0-9\s+-]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();

    if (knownDrug && cleanedName.length < 3) {
      cleanedName = knownDrug.name;
    }

    // Reject OCR gibberish / random fragments instead of creating bogus medicine cards
    if (!isPlausibleMedicineName(cleanedName || knownDrug?.name || '', Boolean(knownDrug))) {
      continue;
    }

    const inferred = inferFormFromPrescription({
      name: cleanedName || knownDrug?.name || null,
      genericName: knownDrug?.genericName || null,
      rawText: line,
      instructions: line,
      dose: null,
      route: null,
      modelForm: null,
    });

    const flags: string[] = ['handwriting_unclear'];
    if (!cleanedName || cleanedName.length < 3) flags.push('name_uncertain');
    if (!freqCode) flags.push('frequency_missing');
    if (!duration.days && !duration.text) flags.push('duration_missing');

    medicines.push({
      rawText: line,
      name: cleanedName || knownDrug?.name || null,
      nameAsRead: null,
      nameCorrected: false,
      genericName: knownDrug?.genericName || null,
      strength,
      form: inferred.form,
      applicationArea: inferred.inferredArea || null,
      formCorrected: inferred.formCorrected,
      isAmbiguousForm: inferred.isAmbiguousForm,
      route: null,
      dose: inferred.form === 'tablet' ? '1 tablet' : inferred.form === 'capsule' ? '1 capsule' : null,
      frequencyCode: freqCode,
      frequencyPlain: freqPlain,
      frequency: freqCode,
      doseSchedule,
      timesPerDay,
      timing,
      asNeeded,
      durationDays: duration.days,
      durationText: duration.text,
      instructions: line,
      confidence: knownDrug ? 0.65 : 0.45,
      illegible: !cleanedName || cleanedName.length < 3,
      flags,
    });
  }

  return {
    isPrescription: true,
    imageQuality: medicines.length > 0 ? 'fair' : 'poor',
    warnings: [
      medicines.length > 0
        ? 'Read on your device with built-in offline OCR (no API key required). Please verify every medicine name, strength, and schedule against your photo.'
        : 'Built-in offline OCR could not reliably read this handwriting on device. Use the zoomed photo above and tap "+ Add Medicine" to enter each medicine safely.',
    ],
    doctorName,
    clinic,
    doctorRegistrationNumber: null,
    patientName: null,
    patientAge: null,
    patientSex: null,
    date: null,
    followUp: null,
    notes: null,
    medicines,
  };
}

export async function runLocalOcrFallback(
  imageBase64: string,
  options?: {
    signal?: AbortSignal;
    onPhase?: (
      phase: 'sending' | 'awaiting_model' | 'headers_received' | 'validating' | 'validated',
      uploadFraction?: number
    ) => void;
  }
): Promise<PrescriptionParseResult> {
  if (options?.signal?.aborted) {
    const err = new Error('Request cancelled');
    err.name = 'AbortError';
    throw err;
  }

  options?.onPhase?.('sending', 1);
  options?.onPhase?.('awaiting_model', 1);

  try {
    const enhanced = await ImageAnalysisService.enhanceForHandwritingOcr(imageBase64);
    const { createWorker } = await import('tesseract.js');
    const workerPromise = (async () => {
      const worker = await createWorker('eng');
      try {
        const res = await worker.recognize(enhanced || imageBase64);
        return res?.data?.text || '';
      } finally {
        await worker.terminate().catch(() => {});
      }
    })();

    const timeoutPromise = new Promise<string>((resolve) => {
      const id = setTimeout(() => resolve(''), 20000);
      options?.signal?.addEventListener(
        'abort',
        () => {
          clearTimeout(id);
          resolve('');
        },
        { once: true }
      );
    });

    const extractedText = await Promise.race([workerPromise, timeoutPromise]);
    if (options?.signal?.aborted) {
      const err = new Error('Request cancelled');
      err.name = 'AbortError';
      throw err;
    }

    options?.onPhase?.('headers_received', 1);
    options?.onPhase?.('validating');
    const result = parsePrescriptionText(extractedText);
    options?.onPhase?.('validated');
    return result;
  } catch (err: any) {
    if (err?.name === 'AbortError' || options?.signal?.aborted) {
      throw err;
    }
    options?.onPhase?.('validating');
    const fallback = parsePrescriptionText('');
    options?.onPhase?.('validated');
    return fallback;
  }
}
