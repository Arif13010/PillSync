import assert from 'node:assert/strict';
import { OfflineAssistantService } from '../offlineAssistant';
import type { StoredMedicine, StoredReminder } from '../db';
import { getLocalDateStr } from '../reminderScheduler';

async function run() {
  console.log('Running PillSync Health Assistant Tests...');
  const assistant = new OfflineAssistantService();
  const todayStr = getLocalDateStr();

  const meds: StoredMedicine[] = [
    {
      id: 'm1',
      prescriptionId: 'rx1',
      userId: 'u1',
      profileId: 'p1',
      name: 'Rablet 20M',
      strength: '20 mg',
      form: 'tablet',
      dose: '1 tablet',
      frequency: 'OD',
      timing: 'empty stomach',
      durationDays: 10,
      confirmed: true,
      confidence: 0.95,
      illegible: false,
      createdAt: todayStr,
    },
    {
      id: 'm2',
      prescriptionId: 'rx1',
      userId: 'u1',
      profileId: 'p1',
      name: 'Augmentin 625',
      strength: '625 mg',
      form: 'tablet',
      dose: '1 tablet',
      frequency: '1-0-1',
      timing: 'after food',
      asNeeded: true,
      confirmed: true,
      confidence: 0.9,
      illegible: false,
      createdAt: todayStr,
    },
  ];

  const rems: StoredReminder[] = [
    {
      id: 'r1',
      medicineId: 'm1',
      prescriptionId: 'rx1',
      userId: 'u1',
      profileId: 'p1',
      medicineName: 'Rablet 20M',
      doseTime: '08:00',
      foodTiming: 'empty stomach',
      remindBeforeMinutes: 0,
      repeatMinutes: 10,
      isActive: true,
      source: 'auto',
      scheduleKind: 'scheduled',
      customDays: 'everyday',
      startDate: todayStr,
      lastStatus: 'pending',
      createdAt: todayStr,
    },
  ];

  const listRes = await assistant.answerQuestion('Name my medicines', meds, rems);
  assert.ok(listRes.text.includes('Rablet 20M'), 'Should list Rablet 20M');
  assert.ok(listRes.text.includes('Augmentin 625'), 'Should list Augmentin 625');

  const todayRes = await assistant.answerQuestion('What medicines today?', meds, []);
  assert.ok(todayRes.text.includes('Rablet 20M'), 'Even with 0 reminders, should list confirmed medicines');
  assert.ok(todayRes.text.includes('Augmentin 625'), 'Should include all active medicines');

  const foodRes = await assistant.answerQuestion('Which ones before food or empty stomach?', meds, rems);
  assert.ok(foodRes.text.includes('empty stomach'));

  console.log('All PillSync Health Assistant Tests PASSED!');
}

run();
