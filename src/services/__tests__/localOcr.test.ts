import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { parsePrescriptionText } from '../localPrescriptionOcr';
import { OCR_PRIMARY_MODEL, shouldFallbackToFlash } from '../geminiPrompts';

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

// API-free & deprecated-model regression guards
assert.ok(
  !parsed.warnings.some((w) => /add a free gemini api key/i.test(w)),
  'Local OCR warning should not nag users for a Gemini API key'
);
assert.equal(OCR_PRIMARY_MODEL, 'gemini-3.8-flash');
assert.equal(
  shouldFallbackToFlash({
    message: '{"error":{"code":404,"message":"This model models/gemini-2.5-pro is no longer available to new users.","status":"NOT_FOUND"}}',
  }),
  true,
  '404/NOT_FOUND deprecated model errors must trigger fallback'
);
const aiConfigSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/services/aiConfig.ts'), 'utf8');
assert.ok(
  !aiConfigSrc.includes('import.meta') || !aiConfigSrc.includes('env?.VITE_GEMINI_API_KEY'),
  'Public client bundles must never inline VITE_GEMINI_API_KEY'
);
const progressSrc = fs.readFileSync(
  path.resolve(process.cwd(), 'src/components/HonestProgressScreen.tsx'),
  'utf8'
);
assert.ok(
  progressSrc.includes('max(64px'),
  'HonestProgressScreen must reserve bottom clearance above Android 3-button nav bar'
);

// Gibberish & header-noise filtering regression (e.g. faint handwritten dermatology Rx)
const noisyRx = `
AL-SHIFA
SKIN, HAIR & GENERAL CLINIC
Dr. Khwaja Basheer Ahmed
Reg No: 12345 MBBS, DDVL
Age: 28 Sex: F Date: 25/12/2026
a g 32 anf NS OD
o --- 1 (N)
99 x 2 d
`;
const parsedNoisy = parsePrescriptionText(noisyRx);
assert.equal(parsedNoisy.medicines.length, 0, 'Gibberish OCR lines like "a g 32 anf NS" must be rejected');
assert.equal(parsedNoisy.imageQuality, 'poor');
assert.ok(parsedNoisy.clinic?.includes('SKIN, HAIR & GENERAL CLINIC'));

console.log('All PillSync Local Offline OCR Parser Tests PASSED!');
