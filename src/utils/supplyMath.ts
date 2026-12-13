import type { StoredMedicine } from '../services/db';

/**
 * Derive how many pills/units are consumed in a single scheduled dose.
 */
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

/**
 * Derive total pills consumed per day from doseSchedule or timesPerDay * pillsPerDose.
 */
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

/**
 * Derive canonical bottle capacity (total) and remaining pill count.
 */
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

/**
 * Pure bottle supply adjustment clamped between 0 and bottle capacity.
 */
export function computeAdjustedSupply(
  med: StoredMedicine,
  delta: number
): { totalPills: number; remainingPills: number } {
  const { total, remaining } = getInitialBottleSupply(med);
  const nextRemaining = Math.max(0, Math.min(total, remaining + delta));
  return { totalPills: total, remainingPills: nextRemaining };
}
