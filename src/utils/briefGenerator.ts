import { StoredMedicine, StoredReminder, ReminderSettings } from '../services/db';
import { getReminderStatusForDate } from '../services/reminderScheduler';

export interface BottleSupplySummary {
  medicine: StoredMedicine;
  remainingPills: number;
  totalPills: number;
  pillsPerDay: number;
  daysRemaining: number;
  urgency: 'on_track' | 'approaching' | 'critical';
  runoutDayLabel: string;
  queueByDayLabel: string;
}

export function getPillsPerDose(med: StoredMedicine): number {
  if (typeof med.pillsPerDose === 'number' && med.pillsPerDose > 0) {
    return med.pillsPerDose;
  }
  const sched = med.doseSchedule;
  if (sched) {
    const vals = [sched.morning, sched.afternoon, sched.night, sched.bedtime].filter(
      (v): v is number => typeof v === 'number' && v > 0
    );
    if (vals.length > 0) return vals[0];
  }
  return 1;
}

export function getPillsPerDay(med: StoredMedicine): number {
  const sched = med.doseSchedule;
  if (sched) {
    const sum =
      (sched.morning || 0) +
      (sched.afternoon || 0) +
      (sched.night || 0) +
      (sched.bedtime || 0);
    if (sum > 0) return sum;
  }
  const times = med.timesPerDay && med.timesPerDay > 0 ? med.timesPerDay : 1;
  return times * getPillsPerDose(med);
}

export function getInitialBottleSupply(med: StoredMedicine): { total: number; remaining: number } {
  const perDay = getPillsPerDay(med);
  const derivedTotal =
    typeof med.totalPills === 'number' && med.totalPills > 0
      ? med.totalPills
      : (med.durationDays && med.durationDays > 0 ? med.durationDays : 14) * perDay;
  const remaining =
    typeof med.remainingPills === 'number' && med.remainingPills >= 0
      ? med.remainingPills
      : derivedTotal;
  return { total: Math.max(derivedTotal, remaining), remaining };
}

function formatWeekdayOffset(daysFromToday: number): string {
  const d = new Date();
  d.setDate(d.getDate() + Math.max(0, daysFromToday));
  return d.toLocaleDateString('en-US', { weekday: 'long' });
}

export function summarizeBottleSupply(med: StoredMedicine): BottleSupplySummary {
  const { total, remaining } = getInitialBottleSupply(med);
  const pillsPerDay = Math.max(1, getPillsPerDay(med));
  const daysRemaining = Math.floor(remaining / pillsPerDay);
  const urgency: BottleSupplySummary['urgency'] =
    daysRemaining > 10 ? 'on_track' : daysRemaining >= 4 ? 'approaching' : 'critical';

  return {
    medicine: med,
    remainingPills: remaining,
    totalPills: total,
    pillsPerDay,
    daysRemaining,
    urgency,
    runoutDayLabel: formatWeekdayOffset(daysRemaining),
    queueByDayLabel: formatWeekdayOffset(Math.max(0, daysRemaining - 2)),
  };
}

/**
 * Plain-English Adherence Brief for the Today screen (1 concise human sentence).
 */
export function buildAdherenceBrief(params: {
  todayReminders: StoredReminder[];
  todayDateStr: string;
  settings: ReminderSettings;
  nextDue?: StoredReminder | null;
}): string {
  const { todayReminders, todayDateStr, settings, nextDue } = params;
  const total = todayReminders.length;
  if (total === 0) {
    return 'No doses are scheduled for today. Scan a bottle or add a reminder to start tracking.';
  }

  const taken = todayReminders.filter(
    (r) => getReminderStatusForDate(r, todayDateStr, settings) === 'taken'
  ).length;
  const missed = todayReminders.filter(
    (r) => getReminderStatusForDate(r, todayDateStr, settings) === 'missed'
  ).length;

  if (taken === total) {
    return `${taken} of ${total} taken today. Every bottle count is synced — nothing left until 8:00 AM tomorrow.`;
  }

  if (missed > 0 && nextDue) {
    return `${taken} of ${total} logged today, and ${missed} dose${missed > 1 ? 's' : ''} slipped past schedule. Next up is ${nextDue.medicineName} at ${nextDue.doseTime}.`;
  }

  if (nextDue) {
    return `${taken} of ${total} logged on time today. Next up is ${nextDue.medicineName} at ${nextDue.doseTime}.`;
  }

  return `${taken} of ${total} doses logged today.`;
}

/**
 * Plain-English Refill Brief for the Refill Runway screen and predictive refill alerts.
 */
export function buildRefillBrief(summary: BottleSupplySummary): string {
  const { medicine, remainingPills, pillsPerDay, daysRemaining, runoutDayLabel, queueByDayLabel } =
    summary;
  const unit = pillsPerDay === 1 ? 'pill' : 'pills';

  if (remainingPills <= 0) {
    return `${medicine.name} is empty (0 left). Refill this bottle before your next scheduled dose.`;
  }

  if (daysRemaining <= 3) {
    return `At ${pillsPerDay} ${unit} a day, ${medicine.name} hits zero ${runoutDayLabel} morning (${remainingPills} left). Queue your refill by ${queueByDayLabel}.`;
  }

  if (daysRemaining <= 10) {
    return `At ${pillsPerDay} ${unit} a day, ${medicine.name} has ${daysRemaining} days of supply (${remainingPills} left). Plan a refill before ${runoutDayLabel}.`;
  }

  return `${medicine.name} is well stocked with ${daysRemaining} days remaining (${remainingPills} pills left at ${pillsPerDay} ${unit} a day).`;
}

/**
 * Specific human copy for Persistent Dose Alert notifications (DESIGN.md Surface 2).
 */
export function buildPersistentDoseAlertBody(params: {
  doseTimeLabel: string;
  medicineName: string;
  strength?: string | null;
  foodTiming?: string | null;
  remainingPills?: number | null;
}): string {
  const medLabel = params.strength
    ? `${params.medicineName} (${params.strength})`
    : params.medicineName;
  const mealPhrase =
    params.foodTiming && params.foodTiming !== 'unspecified'
      ? `Take ${params.foodTiming.replace(/_/g, ' ')}`
      : 'Ready to log';
  const bottleClause =
    typeof params.remainingPills === 'number' && params.remainingPills >= 0
      ? ` — ${params.remainingPills} pills left in this bottle.`
      : '.';
  return `${params.doseTimeLabel} ${medLabel} is waiting. ${mealPhrase}${bottleClause}`;
}
