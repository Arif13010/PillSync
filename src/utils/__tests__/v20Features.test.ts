import assert from 'node:assert/strict';
import type { DoseLog, StoredReminder } from '../../services/db';
import { createDefaultReminderSettings } from '../../services/reminderScheduler';
import { buildAdherenceSummaryReport } from '../adherenceReport';

console.log('Running PillSync v2.0 Feature Tests (30-Day Adherence Report & CSV Export)...');

const settings = createDefaultReminderSettings('user-1');
const refDate = new Date('2026-12-13T12:00:00');

const reminders: StoredReminder[] = [
  {
    id: 'rem-met',
    medicineId: 'med-1',
    prescriptionId: 'rx-1',
    userId: 'user-1',
    profileId: 'prof-1',
    medicineName: 'Metformin "SR"',
    doseTime: '08:00',
    foodTiming: 'after food',
    remindBeforeMinutes: 0,
    repeatMinutes: 10,
    isActive: true,
    startDate: '2026-12-11',
    courseEndDate: '2026-12-13',
    takenDates: {
      '2026-12-11': { takenAt: '2026-12-11T08:05:00Z', actualTime: '08:05' },
      '2026-12-12': { takenAt: '2026-12-12T08:02:00Z', actualTime: '08:02' },
    },
    skippedDates: {
      '2026-12-13': true,
    },
    createdAt: '2026-12-11T00:00:00Z',
  },
];

const doseLogs: DoseLog[] = [
  {
    id: 'log-1',
    userId: 'user-1',
    reminderId: 'rem-met',
    medicineId: 'med-1',
    medicineName: 'Metformin "SR"',
    action: 'taken',
    scheduledTime: '08:00',
    actualTimeStr: '08:05',
    actualTimestamp: '2026-12-11T08:05:00Z',
    dateStr: '2026-12-11',
    source: 'auto',
  },
];

const report = buildAdherenceSummaryReport({
  patientName: 'Ammi',
  reminders,
  doseLogs,
  settings,
  days: 7,
  referenceDate: refDate,
});

assert.equal(report.totalScheduled, 3);
assert.equal(report.totalTaken, 2);
assert.equal(report.totalSkipped, 1);
assert.equal(report.adherencePct, 67);
assert.equal(report.byMedicine.length, 1);
assert.equal(report.byMedicine[0].adherencePct, 67);
assert.ok(report.textReport.includes('PillSync — 7-Day Adherence Report (Ammi)'));
assert.ok(report.csvContent.includes('"Metformin ""SR"""'), 'CSV should properly quote embedded double quotes');

console.log('All PillSync v2.0 Feature Tests PASSED!');
