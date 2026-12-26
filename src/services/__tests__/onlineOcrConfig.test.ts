import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  CANDIDATE_GEMINI_MODELS,
  OCR_PRIMARY_MODEL,
  shouldFallbackToFlash,
} from '../geminiPrompts';

console.log('Running PillSync Online Gemini OCR Config Tests...');

// 1. Live online Gemini 3 model chain (accuracy-verified & fast, no hallucinating lite models first, no deprecated 2.5 models)
assert.equal(OCR_PRIMARY_MODEL, 'gemini-3-flash-preview');
assert.equal(CANDIDATE_GEMINI_MODELS[0], OCR_PRIMARY_MODEL);
assert.ok(CANDIDATE_GEMINI_MODELS.includes('gemini-3.5-flash-lite'));
assert.ok(CANDIDATE_GEMINI_MODELS.includes('gemini-3.8-flash'));
assert.ok(!CANDIDATE_GEMINI_MODELS.includes('gemini-3.1-flash-lite-preview'));
assert.ok(!CANDIDATE_GEMINI_MODELS.includes('gemini-3.1-flash-lite'));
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

// 4. Stateless proxy contract: client distinguishes missingServerKey from upstream 503 overload
assert.ok(
  geminiClientSrc.includes('parsedJson?.missingServerKey'),
  'geminiClient.ts must distinguish missingServerKey from transient upstream 503 errors'
);

// 5. Cloudflare Worker proxy configuration & security sanity checks
const wranglerPath = path.resolve(process.cwd(), 'worker/wrangler.jsonc');
assert.ok(fs.existsSync(wranglerPath), 'worker/wrangler.jsonc must exist');
const wranglerSrc = fs.readFileSync(wranglerPath, 'utf8');
assert.ok(!/AIza[0-9A-Za-z_-]{20,}/.test(wranglerSrc), 'worker/wrangler.jsonc must not contain hardcoded keys');
assert.ok(
  wranglerSrc.includes('"secrets"') && wranglerSrc.includes('"GEMINI_API_KEY"'),
  'GEMINI_API_KEY must be declared under secrets.required in wrangler.jsonc'
);
const varsBlockMatch = wranglerSrc.match(/"vars"\s*:\s*\{[\s\S]*?\}/);
assert.ok(
  !varsBlockMatch || !varsBlockMatch[0].includes('GEMINI_API_KEY'),
  'GEMINI_API_KEY must never be placed in vars'
);
assert.ok(wranglerSrc.includes('"ratelimits"'), 'worker/wrangler.jsonc must declare rate limiting bindings');
assert.ok(wranglerSrc.includes('"nodejs_compat"'), 'worker/wrangler.jsonc must enable nodejs_compat');
assert.ok(wranglerSrc.includes('"traces"'), 'worker/wrangler.jsonc must enable observability traces');

const workerIndexPath = path.resolve(process.cwd(), 'worker/src/index.ts');
assert.ok(fs.existsSync(workerIndexPath), 'worker/src/index.ts must exist');
const workerIndexSrc = fs.readFileSync(workerIndexPath, 'utf8');
assert.ok(
  workerIndexSrc.includes('runTwoPassPrescriptionOcr'),
  'Worker proxy must reuse shared runTwoPassPrescriptionOcr'
);
assert.ok(
  workerIndexSrc.includes('Cache-Control'),
  'Worker proxy must send no-store cache headers for DPDP privacy'
);
assert.ok(
  !workerIndexSrc.includes('passThroughOnException'),
  'Worker proxy must use explicit error handling instead of passThroughOnException'
);

console.log('✓ All PillSync Online Gemini OCR Config Tests PASSED!');
