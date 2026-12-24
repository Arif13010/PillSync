import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { normalizeParsedPrescription } from '../normalizeParsedPrescription';
import { ReviewMedicinesScreen } from '../../components/ReviewMedicinesScreen';
import { SUPPORTED_LANGUAGES } from '../../data/translations';

console.log('Running deterministic normalizeParsedPrescription regression tests...');

// Build a single prescription fixture covering all 6 failure cases + duplicate follow-up
const rawRx = {
  isPrescription: true,
  imageQuality: 'fair',
  warnings: [],
  doctorName: 'Dr. Khwaja Basheer',
  clinic: 'Skin Care Clinic',
  specialty: 'Dermatology',
  diagnosis: 'Scabies',
  complaints: ['Scabies', 'PC - upper back, UL'],
  followUp: {
    text: 'Follow-up after 5 days (5 days)',
    days: 5.2,
  },
  medicines: [
    // Case 1: Nixiper 5% lotion with "at night for 2 nights" and zeroed LLM schedule
    {
      rawText: 'Lot. Nixiper 5% LA at night for 2 nights',
      rawHandwritingText: 'Lot. Nixiper 5%',
      rawTimingShorthand: 'LA',
      box_2d: [180, 60, 260, 880],
      name: 'Nixiper 5%',
      nameCorrected: false,
      form: 'lotion',
      dose: 'Use 1 dose.',
      doseSchedule: { morning: 0, afternoon: 0, night: 0, bedtime: 0 },
      durationDays: null,
      instructions: 'Apply at night for 2 nights',
      isPrn: false,
      asNeeded: false,
      confidence: 0.92,
      illegible: false,
      flags: [],
    },
    // Case 2: Levoriz tablet with "Take 1 tablet at night" & duplicate form suffix
    {
      rawText: 'Tab. Levoriz 5mg HS',
      rawHandwritingText: 'Tab. Levoriz 5mg',
      rawTimingShorthand: null,
      box_2d: [280, 60, 350, 860],
      name: 'Levoriz',
      strength: '5 mg',
      nameCorrected: false,
      form: 'tablet',
      dose: '1 tablet · Tablet',
      doseSchedule: { morning: 0, afternoon: 0, night: 0, bedtime: 0 },
      durationDays: 5,
      instructions: 'Take 1 tablet at night',
      isPrn: false,
      asNeeded: false,
      confidence: 0.91,
      illegible: false,
      flags: [],
    },
    // Case 3: Soap form with robotic "Use 1 dose."
    {
      rawText: 'Scabper Soap during bath',
      rawHandwritingText: 'Scabper Soap',
      rawTimingShorthand: null,
      box_2d: [365, 60, 440, 840],
      name: 'Scabper Soap',
      nameCorrected: false,
      form: 'soap',
      dose: 'Use 1 dose.',
      doseSchedule: { morning: 0, afternoon: 0, night: 0, bedtime: 0 },
      durationDays: null,
      instructions: 'Use 1 dose.',
      isPrn: false,
      asNeeded: false,
      confidence: 0.88,
      illegible: false,
      flags: [],
    },
    // Case 4: Cream with "Back / UL"
    {
      rawText: 'Cr. Mometasone Back / UL',
      rawHandwritingText: 'Cr. Mometasone',
      rawTimingShorthand: 'LA',
      box_2d: [460, 60, 540, 850],
      name: 'Mometasone',
      nameCorrected: false,
      form: 'cream',
      applicationArea: 'Back / UL',
      dose: 'Apply a thin layer',
      doseSchedule: { morning: 0, afternoon: 0, night: 1, bedtime: 0 },
      durationDays: 7,
      instructions: 'Apply on Back / UL',
      isPrn: false,
      asNeeded: false,
      confidence: 0.89,
      illegible: false,
      flags: [],
    },
    // Case 5a: 1-0-1 & x 1/52 shorthand
    {
      rawText: 'Tab. Allegra 120mg 1-0-1 x 1/52',
      rawHandwritingText: 'Tab. Allegra 120 1-0-1 x 1/52',
      rawTimingShorthand: '1-0-1 x 1/52',
      box_2d: [560, 60, 635, 870],
      name: 'Allegra',
      strength: '120 mg',
      nameCorrected: false,
      form: 'tablet',
      dose: '1 tablet',
      doseSchedule: { morning: 0, afternoon: 0, night: 0, bedtime: 0 },
      durationDays: null,
      instructions: '',
      isPrn: false,
      asNeeded: false,
      confidence: 0.94,
      illegible: false,
      flags: [],
    },
    // Case 5b: HS shorthand
    {
      rawText: 'Cap. Pantocid HS x 5 days',
      rawHandwritingText: 'Cap. Pantocid HS x 5d',
      rawTimingShorthand: 'HS',
      box_2d: [650, 60, 725, 840],
      name: 'Pantocid',
      nameCorrected: false,
      form: 'capsule',
      dose: '1 capsule',
      doseSchedule: { morning: 0, afternoon: 0, night: 0, bedtime: 0 },
      durationDays: null,
      instructions: 'x 5 days',
      isPrn: false,
      asNeeded: false,
      confidence: 0.9,
      illegible: false,
      flags: [],
    },
    // Case 6: 35%-confidence medicine with candidate chips + oral-only brand sanity flag on soap
    {
      rawText: 'Lixofer? Soap',
      rawHandwritingText: 'Li[unclear] Soap',
      rawTimingShorthand: null,
      box_2d: [740, 60, 825, 860],
      name: null,
      bestGuess: 'Lixofer',
      candidates: [
        { name: 'Tetmosol Soap', generic: 'Monosulfiram', reason: 'Common scabies soap' },
        { name: 'Permethrin Soap', generic: 'Permethrin 1%', reason: 'Matches dermatology pad' },
        { name: 'Perobar Soap', generic: 'Benzoyl peroxide', reason: 'Similar stroke shape' },
      ],
      nameCorrected: false,
      form: 'soap',
      dose: 'Use 1 dose.',
      doseSchedule: { morning: 0, afternoon: 0, night: 0, bedtime: 0 },
      durationDays: null,
      instructions: '',
      isPrn: false,
      asNeeded: false,
      confidence: 0.35,
      illegible: true,
      flags: ['handwriting_unclear'],
    },
  ],
};

const normalized = normalizeParsedPrescription(rawRx);

// Follow-up deduplication
assert.equal(normalized.followUpDays, 5, 'followUpDays must be rounded single integer 5');
assert.equal(normalized.followUp?.days, 5, 'followUp.days must equal 5');
assert.ok(
  !/\(5 days\)/.test(normalized.followUp?.text || ''),
  `followUp.text must not duplicate (5 days): got "${normalized.followUp?.text}"`
);

// Case 1: Nixiper 5% lotion
const nixiper = normalized.medicines[0];
assert.equal(nixiper.doseSchedule?.night, 1, 'Nixiper must backfill night: 1');
assert.equal(nixiper.timingSource, 'inferred', 'Nixiper timingSource must be inferred');
assert.equal(nixiper.durationDays, 2, 'Nixiper must backfill durationDays: 2');
assert.equal(
  nixiper.naturalInstruction,
  'Apply a thin layer to affected area at night for 2 nights',
  'Nixiper naturalInstruction mismatch'
);
assert.equal(nixiper.foodTiming, 'not_related', 'Topical lotion must not require food timing');

// Case 2: Levoriz tablet
const levoriz = normalized.medicines[1];
assert.equal(levoriz.doseSchedule?.night, 1, 'Levoriz must backfill night: 1');
assert.equal(levoriz.timingSource, 'inferred', 'Levoriz timingSource must be inferred');
assert.equal(levoriz.dose, '1 tablet', 'Must strip redundant "1 tablet · Tablet"');
assert.ok(
  !/1 tablet\s*[·•]\s*tablet/i.test(levoriz.naturalInstruction || ''),
  'Must never emit "1 tablet · Tablet"'
);
assert.ok(
  /take 1 tablet at night/i.test(levoriz.naturalInstruction || ''),
  `Levoriz naturalInstruction must mention taking 1 tablet at night: got "${levoriz.naturalInstruction}"`
);

// Case 3: Soap form
const soap = normalized.medicines[2];
assert.equal(soap.form, 'soap', 'Soap must preserve explicit soap form');
assert.ok(!/use 1 dose/i.test(soap.dose || ''), 'Soap dose must never be "Use 1 dose."');
assert.equal(
  soap.naturalInstruction,
  'Wash affected area as directed',
  'Soap must generate natural wash instruction'
);

// Case 4: Cream with "Back / UL"
const cream = normalized.medicines[3];
assert.ok(
  cream.naturalInstruction?.includes('back and upper limb'),
  `Cream must expand Back / UL to "back and upper limb": got "${cream.naturalInstruction}"`
);

// Case 5a: 1-0-1 x 1/52
const allegra = normalized.medicines[4];
assert.equal(allegra.doseSchedule?.morning, 1, '1-0-1 must backfill morning: 1');
assert.equal(allegra.doseSchedule?.night, 1, '1-0-1 must backfill night: 1');
assert.equal(allegra.durationDays, 7, 'x 1/52 must backfill durationDays: 7');
assert.equal(allegra.timingSource, 'inferred', '1-0-1 must mark timingSource inferred');

// Case 5b: HS x 5 days
const pantocid = normalized.medicines[5];
assert.equal(pantocid.doseSchedule?.night, 1, 'HS must backfill night: 1');
assert.equal(pantocid.durationDays, 5, 'x 5 days must backfill durationDays: 5');
assert.equal(pantocid.timingSource, 'inferred', 'HS must mark timingSource inferred');

// Case 6: 35%-confidence medicine with candidate chips + oral-only sanity flag
const faint = normalized.medicines[6];
assert.equal(faint.needsReview, true, '35%-confidence medicine must set needsReview: true');
assert.equal(faint.bestGuess, 'Lixofer', '35%-confidence medicine should keep bestGuess');
assert.equal(faint.candidates?.length, 3, 'Must preserve 3 candidates');
assert.ok(
  faint.reviewNote?.toLowerCase().includes('iron supplement'),
  `Oral-only brand Lixofer on soap must trigger sanity coach note: got "${faint.reviewNote}"`
);

// Also verify generic faint-handwriting coach note when confidence < 0.70 without oral mismatch
const genericFaint = normalizeParsedPrescription({
  isPrescription: true,
  imageQuality: 'poor',
  warnings: [],
  medicines: [
    {
      rawText: 'Some cream',
      name: 'Momate',
      form: 'cream',
      confidence: 0.52,
      illegible: false,
      asNeeded: false,
      nameCorrected: false,
      flags: [],
      candidates: [{ name: 'Momate', generic: 'Mometasone', reason: 'Matches strokes' }],
    },
  ],
});
assert.equal(genericFaint.medicines[0].needsReview, true);
assert.equal(
  genericFaint.medicines[0].reviewNote,
  'Double-check this name against the cropped line — handwriting is faint'
);

// SSR render check: Review Scan shows cropped line strip, candidate chips, Type manually, and deduplicated follow-up
const reviewHtml = renderToStaticMarkup(
  React.createElement(ReviewMedicinesScreen, {
    imageBase64: 'data:image/png;base64,AA==',
    lineCropImageBase64: 'data:image/png;base64,AA==',
    followUp: normalized.followUp,
    followUpDays: normalized.followUpDays,
    medicines: normalized.medicines,
    language: SUPPORTED_LANGUAGES[0],
    onRetryReading: () => {},
    onConfirm: () => {},
    onCancel: () => {},
  })
);
assert.ok(reviewHtml.includes('Cropped line'), 'Review Scan must render cropped line strip for low confidence');
assert.ok(reviewHtml.includes('Tetmosol Soap'), 'Review Scan must render candidate chip Tetmosol Soap');
assert.ok(reviewHtml.includes('Type manually'), 'Review Scan must render Type manually focus path');
assert.ok(!reviewHtml.includes('(5 days)'), 'Review Scan must never duplicate (5 days) in follow-up');
assert.ok(!reviewHtml.includes('Use 1 dose'), 'Review Scan must never render "Use 1 dose"');
assert.ok(reviewHtml.includes('env(safe-area-inset-bottom)'), 'Sticky footer must keep safe-area clearance');

console.log('✓ All normalizeParsedPrescription & Review Scan regression tests passed!');
