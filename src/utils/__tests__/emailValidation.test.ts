import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  canonicalizeEmail,
  isDisposableEmailDomain,
  isReservedOrFakeDomain,
  validateEmailForLogin,
  validateEmailForSignup,
} from '../emailValidation';
import { TRANSLATIONS } from '../../data/translations';

console.log('Running PillSync Email Validation, Dedup & Login Entry Tests...');

// 1. Valid real email addresses pass
for (const valid of [
  'priya.sharma@gmail.com',
  'arjun.verma@outlook.com',
  'dr.khan@apollo.org.in',
  'name@yahoo.co.in',
  'dev@company.io',
  'patient@proton.me',
  '  Syeda@Gmail.com  ',
]) {
  const res = validateEmailForSignup(valid);
  assert.equal(res.valid, true, `Expected valid email to pass: ${valid} (got ${res.error})`);
  assert.equal(res.normalized, valid.trim().toLowerCase());
}

// 2. Random / malformed email addresses are rejected
for (const bad of [
  '',
  '   ',
  'randomtext',
  'a@b',
  'a@b.c',
  'user@domain.123',
  'user..name@gmail.com',
  '.user@gmail.com',
  'user.@gmail.com',
  'user@gmail..com',
  'user@-gmail.com',
  'user@gmail-.com',
  'user name@gmail.com',
  'a@b@gmail.com',
]) {
  const res = validateEmailForSignup(bad);
  assert.equal(res.valid, false, `Expected malformed email to fail: "${bad}"`);
  const loginRes = validateEmailForLogin(bad);
  assert.equal(loginRes.valid, false, `Expected malformed login email to fail: "${bad}"`);
}

// 3. Reserved / placeholder / test domains are rejected on signup
for (const reserved of [
  'user@example.com',
  'user@sub.example.org',
  'test@test.com',
  'fake@fake.com',
  'hi@asdf.com',
  'a@b.invalid',
  'a@b.localhost',
  'a@b.local',
  'a@b.test',
]) {
  const domain = reserved.split('@')[1];
  assert.equal(isReservedOrFakeDomain(domain), true, `Expected reserved domain: ${domain}`);
  const res = validateEmailForSignup(reserved);
  assert.equal(res.valid, false, `Expected reserved email to fail: ${reserved}`);
  assert.equal(res.code, 'reserved_domain');
}

// 4. Temporary / disposable domains & subdomains are rejected on signup
for (const temp of [
  'abc@mailinator.com',
  'abc@sub.mailinator.com',
  'test@10minutemail.com',
  'user@guerrillamail.com',
  'user@sharklasers.com',
  'user@yopmail.com',
  'user@mail.yopmail.fr',
  'user@temp-mail.org',
  'user@tempmail.com',
  'user@trashmail.com',
  'user@getnada.com',
  'user@maildrop.cc',
  'user@fakeinbox.com',
  'user@mohmal.com',
  'user@emailondeck.com',
  'user@dispostable.com',
  'user@burnermail.io',
]) {
  const domain = temp.split('@')[1];
  assert.equal(isDisposableEmailDomain(domain), true, `Expected disposable domain: ${domain}`);
  const res = validateEmailForSignup(temp);
  assert.equal(res.valid, false, `Expected disposable email to fail: ${temp}`);
  assert.equal(res.code, 'disposable_domain');
}

// 5. Canonicalization & duplicate detection (case, Gmail dots, +tags, googlemail.com)
assert.equal(canonicalizeEmail('Syeda.Arif+rx@googlemail.com'), 'syedaarif@gmail.com');
assert.equal(canonicalizeEmail('User+tag@outlook.com'), 'user@outlook.com');

const existing = ['syeda.arif@gmail.com', 'arjun@outlook.com'];
for (const dup of [
  'syeda.arif@gmail.com',
  'SYEDA.ARIF@GMAIL.COM',
  'syedaarif@gmail.com',
  'syeda.arif+backup@gmail.com',
  'syedaarif@googlemail.com',
  'Arjun+1@outlook.com',
]) {
  const res = validateEmailForSignup(dup, existing);
  assert.equal(res.valid, false, `Expected duplicate email to fail: ${dup}`);
  assert.equal(res.code, 'duplicate');
}

assert.equal(validateEmailForSignup('arjun2@outlook.com', existing).valid, true);

// 6. English auth copy uses "Login" (not "Sign In") and app starts on Login page
assert.equal(TRANSLATIONS.en.loginTitle, 'Login');
assert.equal(TRANSLATIONS.en.loginButton, 'Login');
assert.equal(TRANSLATIONS.en.continueButton, 'Continue to Login');
assert.ok(
  !TRANSLATIONS.en.loginButton.toLowerCase().includes('sign in'),
  'loginButton must not say Sign In'
);

const appSrc = fs.readFileSync(
  path.resolve(process.cwd(), 'src/components/RealPillSyncApp.tsx'),
  'utf8'
);
assert.ok(appSrc.includes('Back to Login'), 'Sign up screen must say Back to Login');
assert.ok(!appSrc.includes('Back to Sign In'), 'Sign up screen must not say Back to Sign In');
assert.ok(
  !appSrc.includes("if (!hasChosenLang) {\r\n              setCurrentScreen('language-select')"),
  'App must start on Login page, not language-select'
);
assert.ok(
  !appSrc.includes("if (!hasChosenLang) {\n              setCurrentScreen('language-select')"),
  'App must start on Login page, not language-select'
);

console.log('✓ All PillSync Email Validation, Dedup & Login Entry tests passed!');
