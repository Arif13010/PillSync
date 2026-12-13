import assert from 'node:assert/strict';
import type { StoredMedicine, StoredReminder } from '../../services/db';
import { createDefaultReminderSettings } from '../../services/reminderScheduler';
import {
  extractIngredientTokens,
  findDuplicateWarnings,
  normalizeMedicineKey,
} from '../duplicateGuard';
import {
  sealBackupPayload,
  unsealBackupPayload,
  type PillSyncBackupData,
} from '../backupPayload';
import { buildCaregiverScheduleShareText } from '../shareSchedule';

console.log('Running PillSync v1.9 Feature Tests (Duplicate Guard, Encrypted Backup, Caregiver Share)...');

function makeMed(overrides: Partial<StoredMedicine> = {}): StoredMedicine {
  return {
    id: 'med-shelf-1',
    prescriptionId: 'rx-1',
    userId: 'user-1',
    profileId: 'prof-1',
    name: 'Dolo 650',
    genericName: 'Paracetamol',
    strength: '650 mg',
    confidence: 0.95,
    illegible: false,
    confirmed: true,
    remainingPills: 12,
    createdAt: '2026-12-10T00:00:00.000Z',
    ...overrides,
  };
}

// 1. Duplicate Guard tests
assert.equal(normalizeMedicineKey('Tab. Paracetamol 500 mg'), 'paracetamol');
assert.deepEqual(
  extractIngredientTokens('Aceclofenac 100 mg + Paracetamol 325 mg'),
  ['aceclofenac', 'paracetamol']
);

const shelfMeds: StoredMedicine[] = [
  makeMed({ id: 'shelf-dolo', name: 'Dolo 650', genericName: 'Paracetamol' }),
  makeMed({ id: 'shelf-met', name: 'Glycomet 500 mg', genericName: 'Metformin' }),
];

const dupMap = findDuplicateWarnings(
  [
    { id: 'scan-1', name: 'Crocin Advance', genericName: 'Paracetamol' },
    { id: 'scan-2', name: 'Tab. Glycomet 500 mg', genericName: 'Metformin' },
    { id: 'scan-3', name: 'Crocin Advance', genericName: 'Paracetamol' },
    { id: 'scan-4', name: 'Atorvastatin 10 mg', genericName: 'Atorvastatin' },
  ],
  shelfMeds
);

assert.ok(dupMap['scan-1']?.some((w) => w.source === 'shelf' && w.matchType === 'shared_ingredient' && w.matchedId === 'shelf-dolo'));
assert.ok(dupMap['scan-1']?.some((w) => w.source === 'scan' && w.matchedId === 'scan-3'));
assert.ok(dupMap['scan-2']?.some((w) => w.source === 'shelf' && w.matchType === 'exact_medicine' && w.matchedId === 'shelf-met'));
assert.equal(dupMap['scan-4'], undefined);

// 2. Encrypted Backup roundtrip & validation tests
const sampleBackup: PillSyncBackupData = {
  schemaVersion: 1,
  exportedAt: '2026-12-13T16:00:00.000Z',
  profiles: [
    {
      id: 'prof-1',
      userId: 'user-1',
      name: 'Ammi',
      relation: 'Mother',
      age: 62,
      language: 'ur',
      isDefault: false,
      createdAt: '2026-12-01T00:00:00.000Z',
    },
  ],
  prescriptions: [],
  medicines: shelfMeds,
  reminders: [],
  doseLogs: [],
  reminderSettings: createDefaultReminderSettings('user-1'),
};

const sealed = await sealBackupPayload(sampleBackup, 'my-secret-pass');
assert.ok(sealed.includes('"format": "pillsync-encrypted-backup"'));
assert.ok(!sealed.includes('Glycomet'), 'Encrypted payload must not expose medicine names in plaintext');

const unsealed = await unsealBackupPayload(sealed, 'my-secret-pass');
assert.equal(unsealed.profiles[0].name, 'Ammi');
assert.equal(unsealed.medicines.length, 2);

await assert.rejects(() => unsealBackupPayload(sealed, 'wrong-pass'), /Incorrect passphrase/);
await assert.rejects(() => unsealBackupPayload('{"bad":true}', 'my-secret-pass'), /Unrecognized PillSync backup/);

// 3. Caregiver Schedule Share formatting tests
const settings = createDefaultReminderSettings('user-1');
const reminders: StoredReminder[] = [
  {
    id: 'rem-2',
    medicineId: 'shelf-met',
    prescriptionId: 'rx-1',
    userId: 'user-1',
    profileId: 'prof-1',
    medicineName: 'Glycomet',
    doseTime: '20:00',
    foodTiming: 'after food',
    remindBeforeMinutes: 0,
    repeatMinutes: 10,
    isActive: true,
    createdAt: '2026-12-01T00:00:00.000Z',
  },
  {
    id: 'rem-1',
    medicineId: 'shelf-dolo',
    prescriptionId: 'rx-1',
    userId: 'user-1',
    profileId: 'prof-1',
    medicineName: 'Dolo 650',
    doseTime: '08:00',
    foodTiming: 'after food',
    remindBeforeMinutes: 0,
    repeatMinutes: 10,
    isActive: true,
    takenDates: { '2026-12-13': { takenAt: '2026-12-13T08:05:00.000Z' } },
    createdAt: '2026-12-01T00:00:00.000Z',
  },
];

const shareEn = buildCaregiverScheduleShareText({
  patientName: 'Ammi',
  dateStr: '2026-12-13',
  todayReminders: reminders,
  medicines: shelfMeds,
  settings,
  langCode: 'en',
});
assert.ok(shareEn.includes('PillSync — Ammi (2026-12-13)'));
assert.ok(shareEn.indexOf('08:00 Dolo 650') < shareEn.indexOf('20:00 Glycomet'), 'Expected chronological ordering');
assert.ok(shareEn.includes('[Taken]') && shareEn.includes('(12 left)'));

const shareHi = buildCaregiverScheduleShareText({
  patientName: 'Ammi',
  dateStr: '2026-12-13',
  todayReminders: reminders,
  medicines: shelfMeds,
  settings,
  langCode: 'hi',
});
assert.ok(shareHi.includes('खाने के बाद'), 'Expected localized Hindi food timing in share summary');

console.log('All PillSync v1.9 Feature Tests PASSED!');
