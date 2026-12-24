import assert from 'node:assert/strict';
import { inferTimingHintFromText } from '../timingHintParser';

console.log('Running PillSync timingHintParser Tests...');

// 1. "at night" + "for 2 nights" -> night slot + 2 days duration
{
  const res = inferTimingHintFromText({
    instructions: 'Apply a thin layer at night for 2 nights',
  });
  assert.equal(res.suggestedSlot, 'night');
  assert.deepEqual(res.suggestedSchedule, { morning: 0, afternoon: 0, night: 1, bedtime: 0 });
  assert.equal(res.suggestedDurationDays, 2);
  assert.equal(res.pillLabel, 'Apply Night Slot');
}

// 2. "after dinner" -> night slot
{
  const res = inferTimingHintFromText({
    instructions: 'Take 1 tablet after dinner',
  });
  assert.equal(res.suggestedSlot, 'night');
  assert.equal(res.pillLabel, 'Apply Night Slot');
}

// 3. "at bedtime" -> bedtime slot
{
  const res = inferTimingHintFromText({
    instructions: 'Take at bedtime for 5 days',
  });
  assert.equal(res.suggestedSlot, 'bedtime');
  assert.deepEqual(res.suggestedSchedule, { morning: 0, afternoon: 0, night: 0, bedtime: 1 });
  assert.equal(res.suggestedDurationDays, 5);
  assert.equal(res.pillLabel, 'Apply Bedtime Slot');
}

// 4. "in the morning" / "after breakfast" -> morning slot
{
  const res = inferTimingHintFromText({
    instructions: 'Use in the morning for 1 week',
  });
  assert.equal(res.suggestedSlot, 'morning');
  assert.equal(res.suggestedDurationDays, 7);
  assert.equal(res.pillLabel, 'Apply Morning Slot');
}

// 5. "after lunch" -> afternoon slot
{
  const res = inferTimingHintFromText({
    instructions: 'Take after lunch',
  });
  assert.equal(res.suggestedSlot, 'afternoon');
  assert.equal(res.pillLabel, 'Apply Afternoon Slot');
}

// 6. No matching hint returns nulls cleanly
{
  const res = inferTimingHintFromText({
    instructions: 'Keep in a cool dry place',
  });
  assert.equal(res.suggestedSlot, null);
  assert.equal(res.suggestedSchedule, null);
  assert.equal(res.suggestedDurationDays, null);
  assert.equal(res.pillLabel, null);
}

console.log('✓ All timingHintParser tests passed!');
