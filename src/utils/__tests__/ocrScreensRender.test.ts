import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { HonestProgressScreen } from '../../components/HonestProgressScreen';
import { PrescriptionCropModal } from '../../components/PrescriptionCropModal';
import { QualityCheckModal } from '../../components/QualityCheckModal';
import { ReviewMedicinesScreen } from '../../components/ReviewMedicinesScreen';
import {
  ConfirmScheduleModal,
  RemindersCreatedSummaryModal,
} from '../../components/ReminderModals';
import { PrescriptionTranslationView } from '../../components/PrescriptionTranslationView';
import { SUPPORTED_LANGUAGES } from '../../data/translations';

console.log('Running PillSync OCR Flow Render Regression Tests...');

const nastyMeds: any[] = [
  { rawText: 'Nixiper 5%', name: 'Nixiper 5%', form: 'lotion', dose: 'Apply a thin layer', frequency: '0-0-1', instructions: 'Apply at night for 2 nights', confidence: 0.92, illegible: false, flags: [], asNeeded: false, nameCorrected: false },
  { rawText: 'Perobar Soap', name: 'Perobar Soap', form: 'other', dose: '1 dose', frequency: '0-0-0-0', instructions: 'Use during bath', confidence: NaN, illegible: false, flags: null, asNeeded: false, nameCorrected: false },
  { rawText: 'Unknown', name: null, form: null, dose: null, frequency: null, instructions: null, confidence: undefined, illegible: true, flags: ['name_uncertain'], asNeeded: false, nameCorrected: false },
  { rawText: 'Cetirizine 10', name: 'Cetirizine', strength: '10 mg', form: 'tablet', dose: '1 tablet', frequency: '0-0-1', timing: 'after food', durationDays: null, instructions: 'After dinner', confidence: 0.85, illegible: false, flags: ['duration_missing'], asNeeded: false, nameCorrected: false },
];

const existingShelf: any[] = [
  { id: 'ex1', prescriptionId: 'rx0', userId: 'u1', profileId: 'p1', name: 'Cetirizine', genericName: 'Cetirizine', strength: '10 mg', form: 'tablet', confirmed: true, confidence: 1, illegible: false, createdAt: '2026-01-01' },
];

const mealTimes = { wake: '07:00', breakfast: '08:00', lunch: '13:00', dinner: '20:00', bedtime: '22:00' };

const progressHtml = renderToStaticMarkup(
  React.createElement(HonestProgressScreen, {
    title: 'Reading Prescription',
    subtitle: 'Checking ink clarity',
    progress: 43,
    steps: ['A', 'B', 'C'],
    currentStepIndex: 1,
    status: 'running',
    language: SUPPORTED_LANGUAGES[0],
    cancelLabel: 'Cancel',
  })
);
assert.ok(progressHtml.includes('43%'), 'Reading progress ring must display 43%');

const cropHtml = renderToStaticMarkup(
  React.createElement(PrescriptionCropModal, {
    isOpen: true,
    imageBase64: 'data:image/png;base64,AA==',
    onCancel: () => {},
    onRotate: () => {},
    onConfirmCrop: () => {},
  })
);
assert.ok(cropHtml.includes('Crop Prescription'), 'Crop modal must render title');
assert.ok(cropHtml.includes('Auto-Fit Page'), 'Crop modal must render Auto-Fit Page');

const qualityHtml = renderToStaticMarkup(
  React.createElement(QualityCheckModal, {
    isOpen: true,
    imageBase64: 'data:image/png;base64,AA==',
    analysis: {
      laplacianVariance: 240, sharpnessScore: 72, averageLuminance: 195, glarePercent: 0,
      paperFillRatio: 0.96, inkContrastRatio: 4.5, readabilityScore: 84,
      isBlurry: false, isDark: false, isLowRes: false, hasExcessBackground: false,
      hasGlare: false, hasLowContrast: false, coachVerdict: 'Handwriting is sharp and well-lit.',
      warnings: [], width: 1800, height: 1400, fileSizeBytes: 10000,
    },
    onRetake: () => {},
    onAdjustCrop: () => {},
    onRotate: () => {},
    onProceed: () => {},
  })
);
assert.ok(qualityHtml.includes('84%'), 'Readability gate must render honest score');
assert.ok(qualityHtml.includes('Handwriting is sharp and well-lit.'), 'Must render coach verdict');

const reviewHtml = renderToStaticMarkup(
  React.createElement(ReviewMedicinesScreen, {
    imageBase64: 'data:image/png;base64,AA==',
    medicines: nastyMeds,
    existingMedicines: existingShelf,
    followUp: null,
    language: SUPPORTED_LANGUAGES[0],
    onRetryReading: () => {},
    onConfirm: () => {},
    onCancel: () => {},
  })
);
assert.ok(reviewHtml.includes('Review Scan'), 'Review screen must render Review Scan');
assert.ok(reviewHtml.includes('Nixiper 5%'), 'Review screen must render medicine name');
assert.ok(!reviewHtml.includes('NaN%'), 'Must never render NaN% for bad confidence');

const wizardHtml = renderToStaticMarkup(
  React.createElement(ConfirmScheduleModal, {
    isOpen: true,
    pendingMeds: nastyMeds,
    mealTimes,
    onCancel: () => {},
    onConfirmSchedule: () => {},
  })
);
assert.ok(wizardHtml.includes('When will you take your first dose?'), 'Wizard step 1 must render');
assert.ok(wizardHtml.includes('Next: Set Durations'), 'Wizard must proceed to step 2 when durations missing');

const summaryHtml = renderToStaticMarkup(
  React.createElement(RemindersCreatedSummaryModal, {
    isOpen: true,
    summaryText: '6 reminders set',
    asNeededCount: 0,
    onReviewReminders: () => {},
    onContinueToPrescription: () => {},
  })
);
assert.ok(summaryHtml.includes('Reminders Created'), 'Summary modal must render');

const detailEnHtml = renderToStaticMarkup(
  React.createElement(PrescriptionTranslationView, {
    prescription: {
      id: 'rx1', userId: 'u1', profileId: 'p1', prescriptionDate: '2023-03-28',
      doctorName: 'Dr. Khwaja Basheer', imageBase64: '', fileSizeBytes: 0, status: 'confirmed',
      createdAt: '2023-03-28T00:00:00Z',
    },
    initialLanguageCode: 'en',
    medicines: nastyMeds.map((m, i) => ({
      ...m, id: 'm' + i, prescriptionId: 'rx1', userId: 'u1', profileId: 'p1',
      name: m.name || 'Med', confirmed: true, createdAt: '2023-03-28T00:00:00Z',
    })),
    onBack: () => {},
  })
);
assert.ok(detailEnHtml.includes('Mar 28, 2023'), 'Detail screen must format human date');
assert.ok(!detailEnHtml.includes('Show original English'), 'Must hide Show original English in English');
assert.ok(detailEnHtml.includes('Needs timing') || detailEnHtml.includes('Set timing'), 'Must show amber timing pill for zeroed slots');

console.log('✓ All OCR Flow Render Regression Tests passed!');
