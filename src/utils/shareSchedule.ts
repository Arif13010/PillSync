import type {
  ReminderSettings,
  StoredMedicine,
  StoredReminder,
} from '../services/db';
import { getReminderStatusForDate } from '../services/reminderScheduler';
import { translateMedicalTerm } from '../data/translations';
import { buildAdherenceBrief } from './briefGenerator';

/**
 * Format a clean, script-accurate daily medication schedule for WhatsApp / SMS caregiver sharing.
 */
export function buildCaregiverScheduleShareText(params: {
  patientName?: string;
  dateStr: string;
  todayReminders: StoredReminder[];
  medicines: StoredMedicine[];
  settings: ReminderSettings;
  langCode: string;
}): string {
  const {
    patientName,
    dateStr,
    todayReminders,
    medicines,
    settings,
    langCode,
  } = params;

  const sorted = [...todayReminders].sort((a, b) =>
    a.doseTime.localeCompare(b.doseTime)
  );
  const nextDue =
    sorted.find((r) => getReminderStatusForDate(r, dateStr, settings) === 'due_now') ||
    sorted.find((r) => {
      const st = getReminderStatusForDate(r, dateStr, settings);
      return st === 'upcoming' || st === 'snoozed';
    }) ||
    null;

  const brief = buildAdherenceBrief({
    todayReminders: sorted,
    todayDateStr: dateStr,
    settings,
    nextDue,
    langCode,
  });

  const header = patientName
    ? `PillSync — ${patientName} (${dateStr})`
    : `PillSync — ${dateStr}`;

  const lines: string[] = [header, brief];

  if (sorted.length > 0) {
    lines.push('');
    for (const r of sorted) {
      const st = getReminderStatusForDate(r, dateStr, settings);
      const statusTag =
        st === 'taken'
          ? '[Taken]'
          : st === 'due_now'
          ? '[Due now]'
          : st === 'snoozed'
          ? '[Snoozed]'
          : st === 'skipped'
          ? '[Skipped]'
          : st === 'missed'
          ? '[Missed]'
          : '[Scheduled]';
      const med = medicines.find((m) => m.id === r.medicineId);
      const strength = med?.strength ? ` (${med.strength})` : '';
      const foodLabel =
        r.foodTiming && r.foodTiming !== 'unspecified'
          ? translateMedicalTerm(r.foodTiming, langCode) || r.foodTiming.replace(/_/g, ' ')
          : '';
      const foodSuffix = foodLabel ? ` — ${foodLabel}` : '';
      const supplySuffix =
        typeof med?.remainingPills === 'number'
          ? ` (${med.remainingPills} left)`
          : '';
      lines.push(
        `- ${r.doseTime} ${r.medicineName}${strength} ${statusTag}${foodSuffix}${supplySuffix}`
      );
    }
  }

  lines.push('');
  lines.push('PillSync is an assistant, not a doctor. Confirm doses with your doctor or pharmacist.');

  return lines.join('\n');
}

/**
 * Share caregiver text via native/Web Share API with automatic clipboard fallback.
 */
export async function shareCaregiverText(
  title: string,
  text: string
): Promise<'shared' | 'copied' | 'failed'> {
  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      await navigator.share({ title, text });
      return 'shared';
    } catch (err: any) {
      if (err?.name === 'AbortError') {
        return 'failed';
      }
    }
  }

  if (
    typeof navigator !== 'undefined' &&
    navigator.clipboard &&
    typeof navigator.clipboard.writeText === 'function'
  ) {
    try {
      await navigator.clipboard.writeText(text);
      return 'copied';
    } catch {
      return 'failed';
    }
  }

  return 'failed';
}
