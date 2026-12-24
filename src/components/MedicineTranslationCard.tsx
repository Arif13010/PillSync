import React, { useState } from 'react';
import {
  Volume2,
  AlertTriangle,
  Clock,
  Utensils,
  Sun,
  Moon,
  Sunrise,
  BedDouble,
  Calendar,
  ChevronDown,
  ChevronUp,
  FileText,
  Pencil,
  Coffee,
  RefreshCw,
} from 'lucide-react';
import { StoredMedicine } from '../services/db';
import { MedicineTranslationResult } from '../services/translationService';
import { SUPPORTED_LANGUAGES, LanguageConfig, translateMedicalTerm } from '../data/translations';
import {
  PRESCRIPTION_UI_LABELS,
  REVIEW_CARD_LABELS,
  toSupportedLang,
} from '../translations/glossary';
import {
  normalizeHandwritingFrequency,
  buildEnglishFrequencySentence,
} from '../utils/frequencyHelper';
import {
  isFoodTimingApplicable,
  isTopicalForm,
  resolveApplicationAreaLabel,
} from '../config/medicineForms';
import { shouldPromptTopicalCheckForSavedMedicine } from '../services/formInference';

interface MedicineTranslationCardProps {
  medicine: StoredMedicine;
  translation?: MedicineTranslationResult;
  targetLanguage: LanguageConfig;
  isLargeText: boolean;
  isPendingTranslation?: boolean;
  hasVoiceForLanguage?: boolean;
  onSpeak: (text: string, langCode: string, itemId: string) => void;
  speakingItemId?: string | null;
  onSelectLanguage?: (lang: LanguageConfig) => void;
  onEditMedicine?: (medicine: StoredMedicine) => void;
  onRetryTranslation?: () => void;
}

export const MedicineTranslationCard: React.FC<MedicineTranslationCardProps> = ({
  medicine,
  translation,
  targetLanguage,
  isLargeText,
  isPendingTranslation = false,
  hasVoiceForLanguage = false,
  onSpeak,
  speakingItemId,
  onSelectLanguage,
  onEditMedicine,
  onRetryTranslation,
}) => {
  const [showOriginalEnglish, setShowOriginalEnglish] = useState(false);

  const langCode = toSupportedLang(targetLanguage.code);
  const ui = PRESCRIPTION_UI_LABELS[langCode];
  const reviewUi = REVIEW_CARD_LABELS[langCode];
  const isUrdu = langCode === 'ur';
  const isSpeakingThis = speakingItemId === medicine.id;

  const normFreq = normalizeHandwritingFrequency(
    medicine.frequency,
    medicine.doseSchedule,
    !!medicine.asNeeded
  );
  const freq = (normFreq.canonicalCode || medicine.frequency || '').toLowerCase().trim();
  const timing = (medicine.timing || '').toLowerCase().trim();
  const hasScheduledSlot =
    normFreq.schedule.morning > 0 ||
    normFreq.schedule.afternoon > 0 ||
    normFreq.schedule.night > 0 ||
    normFreq.schedule.bedtime > 0 ||
    normFreq.specialCode !== null ||
    normFreq.everyHours !== null ||
    Boolean(medicine.asNeeded);

  // Time-of-day indicators (Morning, Afternoon, Night, Bedtime) — monochrome Lucide
  const hasMorning =
    normFreq.schedule.morning > 0 ||
    normFreq.specialCode === 'bd' ||
    normFreq.specialCode === 'tds' ||
    normFreq.specialCode === 'qid';
  const hasAfternoon =
    normFreq.schedule.afternoon > 0 ||
    normFreq.specialCode === 'tds' ||
    normFreq.specialCode === 'qid';
  const hasNight =
    normFreq.schedule.night > 0 ||
    normFreq.specialCode === 'bd' ||
    normFreq.specialCode === 'tds' ||
    normFreq.specialCode === 'qid';
  const hasBedtime =
    normFreq.schedule.bedtime > 0 ||
    normFreq.specialCode === 'hs' ||
    timing.includes('bed');

  // Deduplicate dosage form label: "1 tablet · Tablet" -> "1 tablet"
  const rawDoseText = (medicine.dose || '').trim();
  const localizedFormText = medicine.form ? translateMedicalTerm(medicine.form, langCode) : '';
  const formAlreadyInDose =
    Boolean(rawDoseText && localizedFormText) &&
    (rawDoseText.toLowerCase().includes(localizedFormText.toLowerCase()) ||
      (medicine.form ? rawDoseText.toLowerCase().includes(medicine.form.toLowerCase()) : false));
  const doseFormDisplay = rawDoseText
    ? formAlreadyInDose || !localizedFormText
      ? rawDoseText
      : `${rawDoseText} · ${localizedFormText}`
    : localizedFormText;

  const isEmptyStomach = timing.includes('empty');
  const showFoodBadge =
    Boolean(timing) &&
    timing !== 'unspecified' &&
    timing !== 'anytime' &&
    timing !== 'not_food_related' &&
    isFoodTimingApplicable(medicine.form);
  const localizedArea = isTopicalForm(medicine.form)
    ? resolveApplicationAreaLabel(medicine.applicationArea, langCode)
    : '';
  const showSavedFormPrompt = shouldPromptTopicalCheckForSavedMedicine(medicine);

  // Build "Original [Strength] / Transliterated [Strength]" header
  const strengthStr = (medicine.strength || '').trim();
  const baseOriginal =
    strengthStr && !medicine.name.toLowerCase().includes(strengthStr.toLowerCase())
      ? `${medicine.name} ${strengthStr}`
      : medicine.name;

  const rawTranslit = (translation?.transliteratedName || '').trim();
  const fullTranslit =
    rawTranslit && strengthStr && !rawTranslit.toLowerCase().includes(strengthStr.toLowerCase())
      ? `${rawTranslit} ${strengthStr}`
      : rawTranslit;

  const showDualHeading =
    langCode !== 'en' && fullTranslit && fullTranslit.toLowerCase() !== baseOriginal.toLowerCase();

  const speechText = translation
    ? `${rawTranslit || medicine.name}. ${translation.offlineSentence}. ${
        !translation.hasNumberWarning && translation.aiInstruction ? translation.aiInstruction : ''
      }`
    : `${medicine.name}. ${medicine.dose || ''} ${showFoodBadge ? medicine.timing || '' : ''}`;

  const isOfflineNow = typeof navigator !== 'undefined' ? !navigator.onLine : false;

  return (
    <div
      dir={isUrdu ? 'rtl' : 'ltr'}
      className="p-4 bg-white border border-slate-200 rounded-[16px] shadow-xs transition-all space-y-3"
      style={{ fontFamily: targetLanguage.fontFamily }}
    >
      {/* Card Header: "Paracetamol 500 mg / पैरासिटामोल 500 mg" + Edit / Listen */}
      <div className="flex items-start justify-between gap-3">
        <div className="flex-1 min-w-0">
          <h3
            className={`font-black text-slate-900 tracking-tight leading-snug break-words ${
              isLargeText ? 'text-lg sm:text-xl' : 'text-base'
            }`}
          >
            {showDualHeading ? (
              <>
                <span dir="ltr" className="inline-block font-sans">
                  {baseOriginal}
                </span>{' '}
                <span className="text-slate-400 font-normal">/</span>{' '}
                <span className="text-[#0F6E63]">{fullTranslit}</span>
              </>
            ) : (
              baseOriginal
            )}
          </h3>
        </div>

        {/* Action buttons: Edit & Listen (Listen hidden if no TTS voice is installed for this language) */}
        <div className="flex items-center gap-1.5 shrink-0 font-sans">
          {onEditMedicine && (
            <button
              onClick={() => onEditMedicine(medicine)}
              className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 transition-colors"
              title={ui.editLabel}
            >
              <Pencil className="w-4 h-4" />
            </button>
          )}

          {hasVoiceForLanguage && (
            <button
              onClick={() => onSpeak(speechText, langCode, medicine.id)}
              className={`px-2.5 py-2 rounded-xl transition-all flex items-center gap-1 text-xs font-bold ${
                isSpeakingThis
                  ? 'bg-[#0F6E63] text-white shadow-sm animate-pulse'
                  : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
              }`}
              title={ui.listen}
            >
              <Volume2 className="w-4 h-4" />
              <span className="text-[11px]" style={{ fontFamily: targetLanguage.fontFamily }}>
                {isSpeakingThis ? ui.stop : ui.listen}
              </span>
            </button>
          )}
        </div>
      </div>

      {/* Strict Semantic Badge Bar: Neutral #F1F4F2/#5A6B68 metadata, Amber #FEF3C7/#B45309 only for Set timing */}
      <div className="flex flex-wrap items-center gap-2 text-[12px] font-semibold">
        {doseFormDisplay && (
          <span className="px-2.5 py-1 bg-[#F1F4F2] text-[#5A6B68] rounded-[9999px] inline-flex items-center gap-1">
            <span dir="ltr">{doseFormDisplay}</span>
          </span>
        )}

        {hasScheduledSlot ? (
          <span className="px-2.5 py-1 bg-[#F1F4F2] text-[#5A6B68] rounded-[9999px] inline-flex items-center gap-1.5">
            {hasMorning && <Sunrise className="w-3.5 h-3.5 text-[#5A6B68]" strokeWidth={1.75} />}
            {hasAfternoon && <Sun className="w-3.5 h-3.5 text-[#5A6B68]" strokeWidth={1.75} />}
            {hasNight && <Moon className="w-3.5 h-3.5 text-[#5A6B68]" strokeWidth={1.75} />}
            {hasBedtime && <BedDouble className="w-3.5 h-3.5 text-[#5A6B68]" strokeWidth={1.75} />}
            {!hasMorning && !hasAfternoon && !hasNight && !hasBedtime && (
              <Clock className="w-3.5 h-3.5 text-[#5A6B68]" strokeWidth={1.75} />
            )}
            <span>
              {langCode === 'en'
                ? buildEnglishFrequencySentence(normFreq, medicine.form, medicine.dose)
                : medicine.asNeeded && !freq
                ? translateMedicalTerm('sos', langCode)
                : translateMedicalTerm(freq, langCode)}
            </span>
          </span>
        ) : (
          onEditMedicine ? (
            <button
              type="button"
              onClick={() => onEditMedicine(medicine)}
              className="px-2.5 py-1 bg-[#FEF3C7] text-[#B45309] rounded-[9999px] inline-flex items-center gap-1 cursor-pointer"
            >
              <Clock className="w-3.5 h-3.5 text-[#B45309]" strokeWidth={1.75} />
              <span>Set timing</span>
            </button>
          ) : (
            <span className="px-2.5 py-1 bg-[#FEF3C7] text-[#B45309] rounded-[9999px] inline-flex items-center gap-1">
              <Clock className="w-3.5 h-3.5 text-[#B45309]" strokeWidth={1.75} />
              <span>Needs timing</span>
            </span>
          )
        )}

        {showFoodBadge && (
          <span className="px-2.5 py-1 bg-[#F1F4F2] text-[#5A6B68] rounded-[9999px] inline-flex items-center gap-1">
            {isEmptyStomach ? (
              <Coffee className="w-3.5 h-3.5 text-[#5A6B68]" strokeWidth={1.75} />
            ) : (
              <Utensils className="w-3.5 h-3.5 text-[#5A6B68]" strokeWidth={1.75} />
            )}
            <span>{translateMedicalTerm(timing, langCode)}</span>
            {medicine.timingSuggested && (
              <span className="text-[10px] font-semibold px-1.5 py-0.5 bg-[#FFFFFF] text-[#0F6E63] rounded-[9999px]">
                {reviewUi.suggestedBadge}
              </span>
            )}
          </span>
        )}

        {localizedArea && (
          <span className="px-2.5 py-1 bg-[#F1F4F2] text-[#5A6B68] rounded-[9999px] inline-flex items-center gap-1">
            <span>{localizedArea}</span>
          </span>
        )}

        {medicine.durationDays && (
          <span className="px-2.5 py-1 bg-[#F1F4F2] text-[#5A6B68] rounded-[9999px] inline-flex items-center gap-1 tabular-nums">
            <Calendar className="w-3.5 h-3.5 text-[#5A6B68]" strokeWidth={1.75} />
            <span dir="ltr">{medicine.durationDays}</span>
            <span>{translateMedicalTerm('days', langCode)}</span>
          </span>
        )}
      </div>

      {/* Gentle non-destructive prompt for legacy saved medicines misclassified as tablet */}
      {showSavedFormPrompt && (
        <div className="p-3 bg-[#FEF3C7] border border-[#B45309]/25 rounded-[16px] text-[12px] text-[#B45309] flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <AlertTriangle className="w-4 h-4 text-[#B45309] shrink-0" strokeWidth={1.75} />
            <span className="font-semibold leading-snug">{ui.savedWrongFormPrompt}</span>
          </div>
          {onEditMedicine && (
            <button
              type="button"
              onClick={() => onEditMedicine(medicine)}
              className="px-3 py-1.5 bg-[#FFFFFF] hover:bg-[#F7F8F6] border border-[#B45309]/30 text-[#B45309] rounded-[12px] font-semibold text-[11px] shrink-0"
            >
              {ui.editLabel}
            </button>
          )}
        </div>
      )}

      {/* Optional compact per-card 7-language chips when passed */}
      {onSelectLanguage && (
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none pt-0.5">
          {SUPPORTED_LANGUAGES.map((lang) => {
            const isCardActive = langCode === lang.code;
            return (
              <button
                key={lang.code}
                onClick={() => onSelectLanguage(lang)}
                className={`px-2.5 py-1 rounded-xl text-[10px] font-bold transition-all shrink-0 border cursor-pointer ${
                  isCardActive
                    ? 'bg-[#0F6E63] text-white border-[#0F6E63] shadow-xs'
                    : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                }`}
                style={{ fontFamily: lang.fontFamily }}
              >
                {lang.nativeName}
              </button>
            );
          })}
        </div>
      )}

      {/* Primary Localized Plain Sentence (Layer 1 instant SOV template with Latin digits 0-9) */}
      <div
        className={`p-4 bg-[#F7F8F6] border border-[#E4E8E5] rounded-[16px] text-[#111817] leading-relaxed font-semibold ${
          isLargeText ? 'text-[17px]' : 'text-[15px]'
        }`}
      >
        <div className="flex items-center justify-between gap-2">
          <span className="flex-1">
            {translation?.offlineSentence || ''}
          </span>
          {isPendingTranslation && langCode !== 'en' && (
            <span className="inline-flex items-center gap-1 text-[10px] text-[#0F6E63] font-semibold shrink-0 font-sans">
              <RefreshCw className="w-3 h-3 animate-spin" />
            </span>
          )}
        </div>
      </div>

      {/* Free-text doctor instructions & safety number validation (monochrome FileText icon) */}
      {medicine.instructions && medicine.instructions.trim() && (
        <div className="space-y-1.5 pt-1">
          <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#5A6B68] flex items-center gap-1.5">
            <FileText className="w-3.5 h-3.5 text-[#5A6B68]" strokeWidth={1.75} />
            <span>{ui.doctorInstructionsLabel}</span>
          </div>

          {translation?.hasNumberWarning ? (
            /* Bidirectional number mismatch: do NOT display unsafe AI text; warn and show English beside glossary fallback */
            <div className="p-3 bg-[#FEF3C7] border border-[#B45309]/30 rounded-[16px] text-[12px] text-[#111817] space-y-2">
              <div className="flex items-center gap-1.5 font-semibold text-[#B45309]">
                <AlertTriangle className="w-4 h-4 text-[#B45309] shrink-0" strokeWidth={1.75} />
                <span>{ui.checkTranslationWarning}</span>
              </div>
              <div
                dir="ltr"
                className="p-2 bg-[#FFFFFF] rounded-[12px] border border-[#E4E8E5] text-[12px] font-sans text-[#111817]"
              >
                <span className="text-[10px] font-semibold text-[#5A6B68] block uppercase mb-0.5">
                  English
                </span>
                {medicine.instructions}
              </div>
            </div>
          ) : (
            <div
              className={`p-3 bg-slate-50 rounded-2xl border border-slate-200 text-slate-800 leading-relaxed font-medium ${
                isLargeText ? 'text-sm' : 'text-xs'
              }`}
            >
              {translation?.aiInstruction ? (
                translation.aiInstruction
              ) : isPendingTranslation && !isOfflineNow ? (
                <span className="text-xs text-[#0F6E63] flex items-center gap-1.5">
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  <span>{ui.translating}</span>
                </span>
              ) : (
                <div className="space-y-1">
                  <div dir="ltr" className="font-sans text-slate-700">
                    {medicine.instructions}
                  </div>
                  {langCode !== 'en' && translation?.isOfflinePending && isOfflineNow && (
                    <div className="text-[11px] text-amber-700 flex items-center gap-1 pt-0.5">
                      <Clock className="w-3 h-3 shrink-0" />
                      <span>{ui.offlineNotePending}</span>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Online Retry banner if AI call failed */}
      {translation?.onlineError && langCode !== 'en' && (
        <div className="p-3 bg-[#FEE2E2] border border-[#B91C1C]/25 rounded-[16px] text-[12px] text-[#B91C1C] flex items-center justify-between gap-2">
          <span className="leading-snug font-medium">{ui.onlineErrorTitle}</span>
          {onRetryTranslation && (
            <button
              type="button"
              onClick={onRetryTranslation}
              className="px-3 py-1.5 bg-[#B91C1C] text-white rounded-[12px] font-semibold text-[11px] shrink-0 flex items-center gap-1"
            >
              <RefreshCw className="w-3 h-3" strokeWidth={1.75} />
              <span>{ui.retry}</span>
            </button>
          )}
        </div>
      )}

      {/* Conditional "Show original English" Toggle — hidden when display language is already English */}
      {langCode !== 'en' && (
        <>
          <div className="pt-2 border-t border-[#E4E8E5] flex items-center justify-between">
            <button
              type="button"
              onClick={() => setShowOriginalEnglish(!showOriginalEnglish)}
              className="text-[13px] text-[#0F6E63] font-semibold hover:underline flex items-center gap-1"
            >
              <span>{showOriginalEnglish ? ui.hideOriginalEnglish : ui.showOriginalEnglish}</span>
              {showOriginalEnglish ? (
                <ChevronUp className="w-4 h-4" strokeWidth={1.75} />
              ) : (
                <ChevronDown className="w-4 h-4" strokeWidth={1.75} />
              )}
            </button>
          </div>

          {showOriginalEnglish && (
            <div
              dir="ltr"
              className="p-3 bg-[#F7F8F6] rounded-[16px] border border-[#E4E8E5] text-[13px] text-[#5A6B68] space-y-1 font-sans"
            >
              <div className="font-semibold text-[#111817]">{ui.originalEnglishHeading}</div>
              <div>
                • Medicine: {baseOriginal} {medicine.form ? `(${medicine.form})` : ''}
              </div>
              <div>
                • Schedule: {medicine.dose || '—'} • {medicine.frequency || '—'} (
                {isFoodTimingApplicable(medicine.form)
                  ? medicine.timing || 'unspecified'
                  : 'not related to food'}
                )
              </div>
              {medicine.applicationArea && (
                <div>
                  • Where to apply: {resolveApplicationAreaLabel(medicine.applicationArea, 'en')}
                </div>
              )}
              {medicine.durationDays && <div>• Duration: {medicine.durationDays} days</div>}
              {medicine.instructions && <div>• Instructions: "{medicine.instructions}"</div>}
            </div>
          )}
        </>
      )}
    </div>
  );
};
