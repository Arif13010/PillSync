/**
 * Lightweight deterministic timing-hint parser for OCR review auto-mapping.
 * Reads plain-English hints already extracted in Special Instructions, rawText,
 * frequencyPlain, or durationText (e.g., "at night", "for 2 nights", "after dinner")
 * so medicines pre-select the right slot or offer a 1-tap pill instead of falling
 * into a dead "No times selected" state.
 */

export type TimingSlotKey = 'morning' | 'afternoon' | 'night' | 'bedtime';

export interface TimingSlotSchedule {
  morning: number;
  afternoon: number;
  night: number;
  bedtime: number;
}

export interface TimingHintResult {
  suggestedSlot: TimingSlotKey | null;
  suggestedSchedule: TimingSlotSchedule | null;
  suggestedDurationDays: number | null;
  matchedPhrase: string | null;
  pillLabel: string | null;
}

const SLOT_LABELS: Record<TimingSlotKey, string> = {
  morning: 'Apply Morning Slot',
  afternoon: 'Apply Afternoon Slot',
  night: 'Apply Night Slot',
  bedtime: 'Apply Bedtime Slot',
};

const SLOT_SCHEDULES: Record<TimingSlotKey, TimingSlotSchedule> = {
  morning: { morning: 1, afternoon: 0, night: 0, bedtime: 0 },
  afternoon: { morning: 0, afternoon: 1, night: 0, bedtime: 0 },
  night: { morning: 0, afternoon: 0, night: 1, bedtime: 0 },
  bedtime: { morning: 0, afternoon: 0, night: 0, bedtime: 1 },
};

const SLOT_RULES: { slot: TimingSlotKey; pattern: RegExp }[] = [
  {
    slot: 'bedtime',
    pattern: /\b(at bedtime|before bed|before sleep|going to bed|bedtime|h\.?s\.?)\b/i,
  },
  {
    slot: 'night',
    pattern:
      /\b(at night|every night|tonight|nightly|after dinner|before dinner|night\s*time|for\s+\d+\s+nights?|nocte)\b/i,
  },
  {
    slot: 'afternoon',
    pattern: /\b(in the afternoon|after lunch|before lunch|at lunch|midday|noon)\b/i,
  },
  {
    slot: 'morning',
    pattern:
      /\b(in the morning|every morning|after breakfast|before breakfast|empty stomach|on waking|morning)\b/i,
  },
];

function extractDurationDays(text: string): number | null {
  const nightsMatch = text.match(/\b(?:for\s+|x\s*)?(\d{1,3})\s+nights?\b/i);
  if (nightsMatch) {
    const val = parseInt(nightsMatch[1], 10);
    if (val > 0 && val <= 365) return val;
  }
  const daysMatch = text.match(/\b(?:for\s+|x\s*)?(\d{1,3})\s+days?\b/i);
  if (daysMatch) {
    const val = parseInt(daysMatch[1], 10);
    if (val > 0 && val <= 365) return val;
  }
  const weeksMatch = text.match(/\b(?:for\s+|x\s*)?(\d{1,2})\s+weeks?\b/i);
  if (weeksMatch) {
    const val = parseInt(weeksMatch[1], 10) * 7;
    if (val > 0 && val <= 365) return val;
  }
  return null;
}

export function inferTimingHintFromText(input: {
  instructions?: string | null;
  rawText?: string | null;
  frequencyPlain?: string | null;
  durationText?: string | null;
}): TimingHintResult {
  const combined = [
    input.instructions || '',
    input.frequencyPlain || '',
    input.durationText || '',
    input.rawText || '',
  ]
    .filter(Boolean)
    .join(' · ')
    .trim();

  if (!combined) {
    return {
      suggestedSlot: null,
      suggestedSchedule: null,
      suggestedDurationDays: null,
      matchedPhrase: null,
      pillLabel: null,
    };
  }

  let suggestedSlot: TimingSlotKey | null = null;
  let matchedPhrase: string | null = null;

  for (const rule of SLOT_RULES) {
    const match = combined.match(rule.pattern);
    if (match) {
      suggestedSlot = rule.slot;
      matchedPhrase = match[0];
      break;
    }
  }

  const suggestedDurationDays = extractDurationDays(combined);

  return {
    suggestedSlot,
    suggestedSchedule: suggestedSlot ? { ...SLOT_SCHEDULES[suggestedSlot] } : null,
    suggestedDurationDays,
    matchedPhrase,
    pillLabel: suggestedSlot ? SLOT_LABELS[suggestedSlot] : null,
  };
}
