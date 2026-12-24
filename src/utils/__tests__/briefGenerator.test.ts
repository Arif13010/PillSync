import assert from 'node:assert/strict';
import type { ReminderSettings, StoredMedicine, StoredReminder } from '../../services/db';
import { createDefaultReminderSettings, getLocalDateStr } from '../../services/reminderScheduler';
import {
  computeAdjustedSupply,
  getInitialBottleSupply,
  getPillsPerDay,
  getPillsPerDose,
} from '../supplyMath';
import {
  buildAdherenceBrief,
  buildPersistentDoseAlertBody,
  buildRefillBrief,
  summarizeBottleSupply,
} from '../briefGenerator';

console.log('Running PillSync Supply Math & Localized Brief Tests...');

function makeMedicine(overrides: Partial<StoredMedicine> = {}): StoredMedicine {
  return {
    id: 'med-1',
    prescriptionId: 'rx-1',
    userId: 'user-1',
    profileId: 'prof-1',
    name: 'Metformin',
    strength: '500 mg',
    confidence: 0.98,
    illegible: false,
    confirmed: true,
    createdAt: '2026-12-01T00:00:00.000Z',
    ...overrides,
  };
}

function makeReminder(overrides: Partial<StoredReminder> = {}): StoredReminder {
  return {
    id: 'rem-1',
    medicineId: 'med-1',
    prescriptionId: 'rx-1',
    userId: 'user-1',
    profileId: 'prof-1',
    medicineName: 'Metformin',
    doseTime: '08:00',
    foodTiming: 'after food',
    remindBeforeMinutes: 0,
    repeatMinutes: 10,
    isActive: true,
    slotKey: 'morning',
    createdAt: '2026-12-01T00:00:00.000Z',
    ...overrides,
  };
}

const baseSettings: ReminderSettings = createDefaultReminderSettings('user-1');

// 1. Multi-pill supply math & adjustment consistency
const multiPillMed = makeMedicine({
  doseSchedule: { morning: 2, afternoon: 0, night: 2, bedtime: 0 },
  timesPerDay: 2,
  pillsPerDose: 2,
  durationDays: 10,
});
assert.equal(getPillsPerDose(multiPillMed), 2);
assert.equal(getPillsPerDay(multiPillMed), 4);
assert.deepEqual(getInitialBottleSupply(multiPillMed), { total: 40, remaining: 40 });

const decremented = computeAdjustedSupply(multiPillMed, -2);
assert.deepEqual(decremented, { totalPills: 40, remainingPills: 38 });

const clampedZero = computeAdjustedSupply({ ...multiPillMed, remainingPills: 1 }, -5);
assert.deepEqual(clampedZero, { totalPills: 40, remainingPills: 0 });

const refilled = computeAdjustedSupply({ ...multiPillMed, remainingPills: 6 }, 40);
assert.deepEqual(refilled, { totalPills: 40, remainingPills: 40 });

// 2. Urgency thresholds
const stockedSummary = summarizeBottleSupply(
  makeMedicine({ totalPills: 30, remainingPills: 24, timesPerDay: 2, pillsPerDose: 1 })
);
assert.equal(stockedSummary.daysRemaining, 12);
assert.equal(stockedSummary.urgency, 'on_track');

const approachingSummary = summarizeBottleSupply(
  makeMedicine({ totalPills: 30, remainingPills: 10, timesPerDay: 2, pillsPerDose: 1 })
);
assert.equal(approachingSummary.daysRemaining, 5);
assert.equal(approachingSummary.urgency, 'approaching');

const criticalSummary = summarizeBottleSupply(
  makeMedicine({ name: 'Lisinopril', totalPills: 30, remainingPills: 6, timesPerDay: 2, pillsPerDose: 1 })
);
assert.equal(criticalSummary.daysRemaining, 3);
assert.equal(criticalSummary.urgency, 'critical');

// 3. Adherence brief states (use dynamic today so future runs never drift into the past)
const todayDateStr = getLocalDateStr();
assert.ok(
  buildAdherenceBrief({
    todayReminders: [],
    todayDateStr,
    settings: baseSettings,
  }).includes('Your shelf is clear')
);

const takenReminder = makeReminder({
  id: 'rem-taken',
  takenDates: { [todayDateStr]: { takenAt: `${todayDateStr}T08:05:00.000Z`, actualTime: '08:05' } },
});
const pendingReminder = makeReminder({
  id: 'rem-next',
  medicineName: 'Atorvastatin',
  doseTime: '23:55',
});

assert.ok(
  buildAdherenceBrief({
    todayReminders: [takenReminder],
    todayDateStr,
    settings: baseSettings,
  }).includes('Every dose logged for today')
);

const onTrackBrief = buildAdherenceBrief({
  todayReminders: [takenReminder, pendingReminder],
  todayDateStr,
  settings: baseSettings,
  nextDue: pendingReminder,
});
assert.ok(onTrackBrief.includes('1 of 2') && onTrackBrief.includes('Atorvastatin'));

const missedReminder = makeReminder({
  id: 'rem-missed',
  doseTime: '00:05',
  missedDates: { [todayDateStr]: 'missed' },
});
const missedBrief = buildAdherenceBrief({
  todayReminders: [missedReminder, pendingReminder],
  todayDateStr,
  settings: baseSettings,
  nextDue: pendingReminder,
});
assert.ok(missedBrief.includes('0 of 2') && missedBrief.includes('1 dose slipped'));

// 4. 7-Language coverage for adherence brief, refill brief, and persistent alert body
const langs = ['en', 'hi', 'ur', 'te', 'bn', 'mr', 'ta'] as const;
const refillSummaries = new Set<string>();
for (const langCode of langs) {
  const adh = buildAdherenceBrief({
    todayReminders: [takenReminder, pendingReminder],
    todayDateStr,
    settings: baseSettings,
    nextDue: pendingReminder,
    langCode,
  });
  assert.ok(adh.includes('1') && adh.includes('2') && adh.includes('Atorvastatin'), `Adherence brief missing data for ${langCode}: ${adh}`);

  const ref = buildRefillBrief(criticalSummary, langCode);
  assert.ok(ref.includes('Lisinopril') && ref.includes('6'), `Refill brief missing data for ${langCode}: ${ref}`);
  refillSummaries.add(ref);

  const alert = buildPersistentDoseAlertBody({
    doseTimeLabel: '8:00 AM',
    medicineName: 'Metformin',
    strength: '500 mg',
    foodTiming: 'after food',
    remainingPills: 14,
    langCode,
  });
  assert.ok(alert.includes('8:00 AM') && alert.includes('Metformin (500 mg)') && alert.includes('14'), `Alert missing data for ${langCode}: ${alert}`);
}
assert.equal(refillSummaries.size, 7, 'Expected distinct localized refill briefs for all 7 languages');

console.log('All PillSync Supply Math & Localized Brief Tests PASSED!');
