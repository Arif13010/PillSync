import assert from 'node:assert/strict';
import { parsePrescriptionText } from '../localPrescriptionOcr';

console.log('Running PillSync Local Offline OCR Parser Tests...');

const sampleRx = `
Dr. Ananya Verma
Apollo Health Clinic
1. Tab Augmentin 625 mg 1-0-1 PC x 5 days
2. Cap Pan-D 40 mg OD empty stomach 7 days
3. Syp Crocin 5 ml SOS
`;

const parsed = parsePrescriptionText(sampleRx);
assert.equal(parsed.isPrescription, true);
assert.equal(parsed.doctorName, 'Dr. Ananya Verma');
assert.equal(parsed.clinic, 'Apollo Health Clinic');
assert.equal(parsed.medicines.length, 3);

const med1 = parsed.medicines[0];
assert.equal(med1.form, 'tablet');
assert.equal(med1.strength, '625 mg');
assert.equal(med1.frequencyCode, '1-0-1');
assert.equal(med1.timing, 'after_food');
assert.equal(med1.durationDays, 5);

const med2 = parsed.medicines[1];
assert.equal(med2.form, 'capsule');
assert.equal(med2.frequencyCode, 'OD');
assert.equal(med2.timing, 'empty_stomach');
assert.equal(med2.durationDays, 7);

const med3 = parsed.medicines[2];
assert.equal(med3.form, 'syrup');
assert.equal(med3.asNeeded, true);

console.log('All PillSync Local Offline OCR Parser Tests PASSED!');
