import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  CANDIDATE_GEMINI_MODELS,
  OCR_PRIMARY_MODEL,
  shouldFallbackToFlash,
} from '../geminiPrompts';

console.log('Running PillSync Online Gemini OCR Config Tests...');

// 1. Live online Gemini 3 model chain (no deprecated 2.5 models)
assert.equal(OCR_PRIMARY_MODEL, 'gemini-3.8-flash');
assert.ok(CANDIDATE_GEMINI_MODELS.includes('gemini-3-flash-preview'));
assert.ok(CANDIDATE_GEMINI_MODELS.includes('gemini-3.5-flash-lite'));
assert.ok(CANDIDATE_GEMINI_MODELS.includes('gemini-3.1-flash-lite'));
assert.ok(!CANDIDATE_GEMINI_MODELS.includes('gemini-2.5-pro'));
assert.ok(!CANDIDATE_GEMINI_MODELS.includes('gemini-2.5-flash'));

// 2. Fallbacks trigger on 404, 429, 503 UNAVAILABLE / high demand, and timeouts
for (const err of [
  { status: 404, message: 'NOT_FOUND' },
  { status: 503, message: 'This model is currently experiencing high demand.' },
  { status: 429, message: 'RESOURCE_EXHAUSTED' },
  { message: 'This model models/gemini-2.5-pro is no longer available to new users.' },
  { message: 'Request timed out' },
]) {
  assert.equal(shouldFallbackToFlash(err), true, `Expected fallback for ${JSON.stringify(err)}`);
}

// 3. Built-in offline Tesseract OCR is completely removed
assert.equal(
  fs.existsSync(path.resolve(process.cwd(), 'src/services/localPrescriptionOcr.ts')),
  false,
  'localPrescriptionOcr.ts must remain removed'
);
const pkgJson = fs.readFileSync(path.resolve(process.cwd(), 'package.json'), 'utf8');
assert.ok(!pkgJson.includes('"tesseract.js"'), 'tesseract.js must be removed from package.json');

const geminiClientSrc = fs.readFileSync(
  path.resolve(process.cwd(), 'src/services/geminiClient.ts'),
  'utf8'
);
assert.ok(
  !geminiClientSrc.includes('localPrescriptionOcr'),
  'geminiClient.ts must never fall back to localPrescriptionOcr'
);

const aiConfigSrc = fs.readFileSync(
  path.resolve(process.cwd(), 'src/services/aiConfig.ts'),
  'utf8'
);
assert.ok(
  !aiConfigSrc.includes('env?.VITE_GEMINI_API_KEY'),
  'Public client bundles must never inline VITE_GEMINI_API_KEY'
);

console.log('✓ All PillSync Online Gemini OCR Config Tests PASSED!');
