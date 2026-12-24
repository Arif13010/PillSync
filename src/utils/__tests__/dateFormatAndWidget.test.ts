import assert from 'node:assert/strict';
import {
  formatCourseDayLabel,
  formatFirstDoseLabel,
  formatHumanDate,
  formatShortHumanDate,
  formatTime12h,
} from '../dateFormat';
import { computeGlanceWidgetSnapshot } from '../../components/DoseWidget';
import type { StoredReminder } from '../../services/db';

console.log('Running PillSync dateFormat & DoseWidget Tests...');

assert.equal(formatHumanDate('2023-03-28'), 'Mar 28, 2023');
assert.equal(formatHumanDate('2026-12-25T10:30:00Z'), 'Dec 25, 2026');
assert.equal(formatShortHumanDate('2026-12-25'), 'Dec 25');
assert.equal(formatTime12h('20:00'), '8:00 PM');
assert.equal(formatTime12h('08:00'), '8:00 AM');
assert.equal(formatTime12h('00:05'), '12:05 AM');
assert.equal(formatTime12h('12:30'), '12:30 PM');

const refNow = new Date(2026, 11, 24, 15, 0, 0); // Dec 24, 2026 3:00 PM
assert.equal(formatFirstDoseLabel('2026-12-24', '20:00', refNow), 'Tonight · 8:00 PM');
assert.equal(formatFirstDoseLabel('2026-12-25', '08:00', refNow), 'Tomorrow · 8:00 AM');
assert.equal(formatFirstDoseLabel('2026-12-28', '09:30', refNow), 'Dec 28 · 9:30 AM');

assert.equal(
  formatCourseDayLabel({
    startDate: '2026-12-24',
    courseEndDate: '2026-12-25',
    ongoing: false,
    dateStr: '2026-12-24',
    slotKey: 'night',
  }),
  'Night 1 of 2'
);
assert.equal(
  formatCourseDayLabel({
    startDate: '2026-12-24',
    courseEndDate: '2026-12-28',
    ongoing: false,
    dateStr: '2026-12-25',
    slotKey: 'morning',
  }),
  'Day 2 of 5'
);

const sampleReminder: StoredReminder = {
  id: 'rem_test_w1',
  medicineId: 'med_1',
  prescriptionId: 'rx_1',
  userId: 'user_1',
  profileId: 'prof_1',
  medicineName: 'Nixiper 5%',
  doseTime: '20:00',
  foodTiming: 'unspecified',
  slotKey: 'night',
  doseSentence: 'Apply a thin layer at night.',
  remindBeforeMinutes: 0,
  repeatMinutes: 10,
  isActive: true,
  lastStatus: 'pending',
  createdAt: '2026-12-24T10:00:00.000Z',
};

const snap = computeGlanceWidgetSnapshot({
  nextDue: sampleReminder,
  takenCount: 0,
  totalCount: 3,
  followUpDays: 5,
  firstDosePending: true,
  now: refNow, // 3:00 PM -> 20:00 is 5h away -> shows 0/3 ratio
});
assert.equal(snap.heroValue, '0/3');
assert.equal(snap.coachLine, 'First dose tonight at 8:00 PM · 5-day follow-up');

const countdownSnap = computeGlanceWidgetSnapshot({
  nextDue: sampleReminder,
  takenCount: 0,
  totalCount: 3,
  followUpDays: 5,
  firstDosePending: true,
  now: new Date(2026, 11, 24, 19, 15, 0), // 7:15 PM -> 45m until 8:00 PM
});
assert.equal(countdownSnap.heroValue, '45m');
assert.equal(countdownSnap.coachLine, 'First dose tonight at 8:00 PM · 5-day follow-up');

console.log('✓ All dateFormat & DoseWidget tests passed!');
