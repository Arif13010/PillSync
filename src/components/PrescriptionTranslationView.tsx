import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  ArrowLeft,
  Share2,
  RefreshCw,
  Type,
  Info,
  WifiOff,
  AlertCircle,
  FileDown,
  FileText,
  CalendarClock,
  AlertTriangle,
} from 'lucide-react';
import { StoredPrescription, StoredMedicine, PatientProfile } from '../services/db';
import {
  translationService,
  MedicineTranslationResult,
  PrescriptionTextTranslation,
} from '../services/translationService';
import { SUPPORTED_LANGUAGES, LanguageConfig } from '../data/translations';
import {
  PRESCRIPTION_UI_LABELS,
  PROGRESS_UI_STRINGS,
  toSupportedLang,
} from '../translations/glossary';
import { generateTranslatedPrescriptionPdf } from '../services/pdfExport';
import { ensureLanguageFontsLoaded } from '../utils/fontLoader';
import { formatHumanDate } from '../utils/dateFormat';
import { MedicineTranslationCard } from './MedicineTranslationCard';
import { ManualMedicineModal } from './ManualMedicineModal';
import { HonestProgressScreen, HonestProgressStatus } from './HonestProgressScreen';

interface PrescriptionTranslationViewProps {
  prescription: StoredPrescription;
  medicines: StoredMedicine[];
  patientProfile?: PatientProfile;
  initialLanguageCode?: string;
  onBack: () => void;
  onUpdateLanguagePreference?: (langCode: string) => void;
  onEditMedicine?: (updatedMed: StoredMedicine) => Promise<void>;
}

const VOICE_LOCALE_PREFIX: Record<string, string[]> = {
  en: ['en'],
  hi: ['hi'],
  ur: ['ur'],
  te: ['te'],
  bn: ['bn'],
  mr: ['mr'],
  ta: ['ta'],
};

export const PrescriptionTranslationView: React.FC<PrescriptionTranslationViewProps> = ({
  prescription,
  medicines,
  patientProfile,
  initialLanguageCode = 'en',
  onBack,
  onUpdateLanguagePreference,
  onEditMedicine,
}) => {
  const [selectedLanguage, setSelectedLanguage] = useState<LanguageConfig>(() => {
    const resolvedCode = prescription.preferredLanguage || initialLanguageCode || 'en';
    return (
      SUPPORTED_LANGUAGES.find((l) => l.code === resolvedCode) || SUPPORTED_LANGUAGES[0]
    );
  });

  const [translations, setTranslations] = useState<Record<string, MedicineTranslationResult>>({});
  const [rxTexts, setRxTexts] = useState<PrescriptionTextTranslation>({});
  const [pendingItemIds, setPendingItemIds] = useState<string[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [editingMedicine, setEditingMedicine] = useState<StoredMedicine | null>(null);

  const [isLargeText, setIsLargeText] = useState(false);
  const [speakingItemId, setSpeakingItemId] = useState<string | null>(null);
  const [availableVoices, setAvailableVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [showShareMenu, setShowShareMenu] = useState(false);
  const [isExportingPdf, setIsExportingPdf] = useState(false);

  // Honest Progress State for Translation step
  const [transProgress, setTransProgress] = useState(0);
  const [transStepIndex, setTransStepIndex] = useState(0);
  const [transStatus, setTransStatus] = useState<HonestProgressStatus>('running');
  const transAbortRef = useRef<AbortController | null>(null);
  const transTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const activeLangRef = useRef(selectedLanguage);
  activeLangRef.current = selectedLanguage;

  useEffect(() => {
    ensureLanguageFontsLoaded(selectedLanguage.code);
  }, [selectedLanguage.code]);

  // Detect installed SpeechSynthesis voices so Listen button is hidden when language voice is absent
  useEffect(() => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;

    const loadVoices = () => {
      try {
        const list = window.speechSynthesis.getVoices();
        if (list && list.length > 0) {
          setAvailableVoices(list);
        }
      } catch {
        // ignore
      }
    };

    loadVoices();
    window.speechSynthesis.addEventListener?.('voiceschanged', loadVoices);
    return () => {
      window.speechSynthesis.removeEventListener?.('voiceschanged', loadVoices);
    };
  }, []);

  const hasVoiceForLanguage = useCallback(
    (code: string): boolean => {
      if (typeof window === 'undefined' || !('speechSynthesis' in window)) return false;
      const prefixes = VOICE_LOCALE_PREFIX[code] || [code];
      return availableVoices.some((v) =>
        prefixes.some((p) => v.lang.toLowerCase().startsWith(p))
      );
    },
    [availableVoices]
  );

  const clearTransTimer = () => {
    if (transTimerRef.current) {
      clearInterval(transTimerRef.current);
      transTimerRef.current = null;
    }
  };

  const loadTranslations = useCallback(
    async (lang: LanguageConfig) => {
      if (transAbortRef.current) {
        transAbortRef.current.abort();
      }
      clearTransTimer();

      const abortController = new AbortController();
      transAbortRef.current = abortController;
      setLoadError(null);
      setTransStatus('running');
      setTransProgress(10);
      setTransStepIndex(0);

      try {
        const finalState = await translationService.translateFullPrescription(
          prescription,
          medicines,
          lang.code,
          (cachedInitial) => {
            if (activeLangRef.current.code !== lang.code || abortController.signal.aborted) return;
            setTranslations(cachedInitial.medicines);
            setRxTexts(cachedInitial.prescriptionTexts);
            setPendingItemIds(cachedInitial.pendingItemIds);
            const willCallNetwork = cachedInitial.pendingItemIds.length > 0 && navigator.onLine;
            setIsLoading(willCallNetwork);
            if (willCallNetwork) {
              setTransProgress(25);
              setTransStepIndex(1);
            }
          },
          {
            signal: abortController.signal,
            onPhase: (phase) => {
              if (activeLangRef.current.code !== lang.code || abortController.signal.aborted) return;
              if (phase === 'preparing') {
                setTransStepIndex(0);
                setTransProgress((p) => Math.max(p, 15));
              } else if (phase === 'translating') {
                setTransStepIndex(1);
                setTransProgress((p) => Math.max(p, 30));
                const waitStart = Date.now();
                clearTransTimer();
                transTimerRef.current = setInterval(() => {
                  const elapsedSec = (Date.now() - waitStart) / 1000;
                  const curve = Math.min(89.9, 90 - 60 * Math.exp(-elapsedSec / 8));
                  setTransProgress((prev) => Math.max(prev, curve));
                }, 150);
              } else if (phase === 'checking_numbers') {
                clearTransTimer();
                setTransStepIndex(2);
                setTransProgress((p) => Math.max(p, 95));
              } else if (phase === 'complete') {
                clearTransTimer();
                setTransStepIndex(2);
                setTransProgress(100);
                setTransStatus('complete');
              }
            },
          }
        );

        clearTransTimer();
        if (activeLangRef.current.code !== lang.code || abortController.signal.aborted) return;
        setTranslations(finalState.medicines);
        setRxTexts(finalState.prescriptionTexts);
        setPendingItemIds(finalState.pendingItemIds);
        if (finalState.onlineError) {
          setLoadError(finalState.onlineError);
        }
      } catch (err: any) {
        clearTransTimer();
        if (err?.name === 'AbortError' || abortController.signal.aborted) {
          setIsLoading(false);
          setPendingItemIds([]);
          return;
        }
        if (activeLangRef.current.code !== lang.code) return;
        setLoadError(err?.message || 'Unable to translate free-text instructions right now.');
      } finally {
        clearTransTimer();
        if (activeLangRef.current.code === lang.code) {
          setIsLoading(false);
          setPendingItemIds([]);
        }
      }
    },
    [prescription, medicines]
  );

  useEffect(() => {
    loadTranslations(selectedLanguage);
  }, [selectedLanguage, loadTranslations]);

  // Finish pending offline translations automatically when internet returns
  useEffect(() => {
    const handleOnline = () => {
      loadTranslations(activeLangRef.current);
    };
    window.addEventListener('online', handleOnline);
    return () => window.removeEventListener('online', handleOnline);
  }, [loadTranslations]);

  // Cleanup active speech and in-flight translation requests on unmount
  useEffect(() => {
    return () => {
      if (transAbortRef.current) {
        transAbortRef.current.abort();
      }
      clearTransTimer();
      if ('speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  const langCode = toSupportedLang(selectedLanguage.code);
  const ui = PRESCRIPTION_UI_LABELS[langCode];
  const isUrdu = langCode === 'ur';
  const progressStrings = PROGRESS_UI_STRINGS[langCode];

  const handleCancelTranslation = () => {
    if (transAbortRef.current) {
      transAbortRef.current.abort();
    }
    clearTransTimer();
    setIsLoading(false);
    setPendingItemIds([]);
  };

  const handleSelectLanguage = (lang: LanguageConfig) => {
    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
      setSpeakingItemId(null);
    }
    setSelectedLanguage(lang);
    if (onUpdateLanguagePreference) {
      onUpdateLanguagePreference(lang.code);
    }
  };

  const handleSpeak = (text: string, code: string, itemId: string) => {
    if (!('speechSynthesis' in window)) return;

    if (speakingItemId === itemId) {
      window.speechSynthesis.cancel();
      setSpeakingItemId(null);
      return;
    }

    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    const langMap: Record<string, string> = {
      en: 'en-IN',
      hi: 'hi-IN',
      ur: 'ur-PK',
      te: 'te-IN',
      bn: 'bn-IN',
      mr: 'mr-IN',
      ta: 'ta-IN',
    };
    const matchingVoice = availableVoices.find((v) =>
      v.lang.toLowerCase().startsWith(code.toLowerCase())
    );
    if (matchingVoice) {
      utterance.voice = matchingVoice;
      utterance.lang = matchingVoice.lang;
    } else {
      utterance.lang = langMap[code] || 'en-IN';
    }
    utterance.rate = 0.9;

    utterance.onend = () => setSpeakingItemId(null);
    utterance.onerror = () => setSpeakingItemId(null);

    setSpeakingItemId(itemId);
    window.speechSynthesis.speak(utterance);
  };

  const handleShareText = async () => {
    setShowShareMenu(false);
    const summaryLines = medicines.map((m) => {
      const tr = translations[m.id];
      const orig = m.strength && !m.name.includes(m.strength) ? `${m.name} ${m.strength}` : m.name;
      const namePart =
        langCode !== 'en' && tr?.transliteratedName && tr.transliteratedName !== m.name
          ? `${orig} / ${tr.transliteratedName}`
          : orig;
      const sentence = tr?.offlineSentence || '';
      return `• ${namePart}: ${sentence}`;
    });

    const humanVisitDate = formatHumanDate(prescription.prescriptionDate);
    const parts = [
      `PillSync — ${ui.headerTitle} (${selectedLanguage.nativeName})`,
      `${ui.visitDate}: ${humanVisitDate}`,
      prescription.doctorName ? `${ui.doctorLabel}: ${prescription.doctorName}` : '',
      prescription.clinic ? `${ui.clinicLabel}: ${prescription.clinic}` : '',
      rxTexts.followUpText ? `${ui.followUpLabel}: ${rxTexts.followUpText}` : '',
      rxTexts.notesText ? `${ui.notesLabel}: ${rxTexts.notesText}` : '',
      '',
      `${ui.medicationsSectionTitle}:`,
      ...summaryLines,
      '',
      ui.disclaimer,
    ].filter((line, idx, arr) => line !== '' || (idx > 0 && arr[idx - 1] !== ''));

    const shareContent = parts.join('\n');

    if (navigator.share) {
      try {
        await navigator.share({
          title: `PillSync - ${selectedLanguage.englishName}`,
          text: shareContent,
        });
        return;
      } catch {
        // Fallback to clipboard below
      }
    }
    await navigator.clipboard.writeText(shareContent);
  };

  const handleSharePdf = async () => {
    setShowShareMenu(false);
    setIsExportingPdf(true);
    try {
      const pdfBlob = await generateTranslatedPrescriptionPdf({
        prescription,
        medicines,
        patientProfile,
        language: selectedLanguage,
        translations,
        rxTexts,
      });

      const fileName = `PillSync_Prescription_${selectedLanguage.code}_${prescription.prescriptionDate}.pdf`;
      const file = new File([pdfBlob], fileName, { type: 'application/pdf' });

      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        try {
          await navigator.share({
            title: `PillSync - ${selectedLanguage.nativeName}`,
            text: ui.disclaimer,
            files: [file],
          });
          return;
        } catch {
          // User cancelled or file share unsupported — trigger download below
        }
      }

      const url = URL.createObjectURL(pdfBlob);
      const link = document.createElement('a');
      link.href = url;
      link.download = fileName;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    } catch (err) {
      console.error('PDF export failed:', err);
    } finally {
      setIsExportingPdf(false);
    }
  };

  const isOfflineNow = typeof navigator !== 'undefined' ? !navigator.onLine : false;
  const hasOfflinePendingItems =
    langCode !== 'en' &&
    isOfflineNow &&
    (Object.values(translations).some((r) => r.isOfflinePending) ||
      !!rxTexts.notesPendingOffline ||
      !!rxTexts.followUpPendingOffline);

  const voiceAvailable = hasVoiceForLanguage(langCode);

  return (
    <div
      dir={isUrdu ? 'rtl' : 'ltr'}
      className="flex-1 flex flex-col bg-[#F7F8F6] overflow-y-auto min-h-full"
      style={{ fontFamily: selectedLanguage.fontFamily }}
    >
      {/* Unified #F7F8F6 Light Header (keeps status-bar icons crisp) */}
      <div className="px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-3 bg-[#F7F8F6] border-b border-[#E4E8E5] sticky top-0 z-20 shrink-0 flex items-center justify-between gap-2">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onBack}
            className="w-10 h-10 rounded-[16px] bg-[#FFFFFF] hover:border-[#0F6E63] border border-[#E4E8E5] text-[#111817] flex items-center justify-center transition-colors shrink-0"
            title="Back"
            aria-label="Back"
          >
            <ArrowLeft className={`w-4 h-4 ${isUrdu ? 'rotate-180' : ''}`} strokeWidth={1.75} />
          </button>
          <div className="min-w-0">
            <h2 className="text-[17px] font-semibold text-[#111817] leading-tight truncate">
              Prescription
            </h2>
            <div className="text-[12px] text-[#5A6B68] flex items-center gap-1.5 font-sans min-w-0 mt-0.5">
              <span className="whitespace-nowrap tabular-nums">
                {formatHumanDate(prescription.prescriptionDate)}
              </span>
              {prescription.doctorName && (
                <>
                  <span className="shrink-0">·</span>
                  <span className="font-medium text-[#111817] truncate">
                    {prescription.doctorName}
                  </span>
                </>
              )}
            </div>
          </div>
        </div>

        {/* Action Controls: Large Text Toggle (A+) & Share (Text + PDF) */}
        <div className="flex items-center gap-2 relative shrink-0 font-sans">
          <button
            type="button"
            onClick={() => setIsLargeText(!isLargeText)}
            className={`h-10 px-3 rounded-[16px] text-[12px] font-semibold border transition-colors flex items-center gap-1 ${
              isLargeText
                ? 'bg-[#0F6E63] text-white border-[#0F6E63]'
                : 'bg-[#FFFFFF] text-[#111817] border-[#E4E8E5] hover:border-[#0F6E63]'
            }`}
            title="A+"
          >
            <Type className="w-3.5 h-3.5" strokeWidth={1.75} />
            <span>A+</span>
          </button>

          <button
            type="button"
            onClick={() => setShowShareMenu(!showShareMenu)}
            disabled={isExportingPdf}
            className="w-10 h-10 rounded-[16px] bg-[#FFFFFF] hover:border-[#0F6E63] text-[#111817] border border-[#E4E8E5] transition-colors flex items-center justify-center"
            title={ui.shareText}
            aria-label={ui.shareText}
          >
            {isExportingPdf ? (
              <RefreshCw className="w-4 h-4 animate-spin text-[#0F6E63]" strokeWidth={1.75} />
            ) : (
              <Share2 className="w-4 h-4" strokeWidth={1.75} />
            )}
          </button>

          {showShareMenu && (
            <div
              className={`absolute top-12 ${
                isUrdu ? 'left-0' : 'right-0'
              } w-48 bg-[#FFFFFF] rounded-[16px] border border-[#E4E8E5] p-1.5 z-30`}
              style={{ fontFamily: selectedLanguage.fontFamily }}
            >
              <button
                type="button"
                onClick={handleShareText}
                className="w-full px-3 py-2 text-left text-[13px] font-semibold text-[#111817] hover:bg-[#F7F8F6] rounded-[12px] flex items-center gap-2"
              >
                <FileText className="w-4 h-4 text-[#5A6B68] shrink-0" strokeWidth={1.75} />
                <span>{ui.shareText}</span>
              </button>
              <button
                type="button"
                onClick={handleSharePdf}
                className="w-full px-3 py-2 text-left text-[13px] font-semibold text-[#111817] hover:bg-[#F7F8F6] rounded-[12px] flex items-center gap-2"
              >
                <FileDown className="w-4 h-4 text-[#5A6B68] shrink-0" strokeWidth={1.75} />
                <span>{ui.sharePdf}</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* 7-LANGUAGE SELECTOR CHIPS */}
      <div className="px-4 py-3 bg-[#FFFFFF] border-b border-[#E4E8E5] shrink-0">
        <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#5A6B68] mb-2 flex items-center justify-between">
          <span>{ui.viewInLabel}</span>
          {isLoading && (
            <span className="text-[#0F6E63] font-semibold flex items-center gap-1 text-[11px] normal-case tracking-normal">
              <RefreshCw className="w-3 h-3 animate-spin" strokeWidth={1.75} />
              <span>{ui.translating}</span>
            </span>
          )}
        </div>

        <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-none">
          {SUPPORTED_LANGUAGES.map((lang) => {
            const isSelected = selectedLanguage.code === lang.code;
            return (
              <button
                key={lang.code}
                type="button"
                onClick={() => handleSelectLanguage(lang)}
                className={`px-3 py-1.5 rounded-[9999px] text-[12px] font-semibold transition-colors shrink-0 border cursor-pointer ${
                  isSelected
                    ? 'bg-[#0F6E63] text-white border-[#0F6E63]'
                    : 'bg-[#F1F4F2] text-[#5A6B68] border-[#E4E8E5] hover:border-[#0F6E63]'
                }`}
                style={{ fontFamily: lang.fontFamily }}
              >
                {lang.nativeName}
              </button>
            );
          })}
        </div>
      </div>

      {/* Main Body */}
      <div className="p-4 space-y-4 flex-1">
        {/* Reusable Honest Progress Card for uncached translations */}
        {isLoading && pendingItemIds.length > 0 && langCode !== 'en' && (
          <HonestProgressScreen
            compact
            title={progressStrings.translatingTitle(selectedLanguage.nativeName)}
            subtitle={progressStrings.translationSteps[transStepIndex]}
            progress={transProgress}
            steps={progressStrings.translationSteps}
            currentStepIndex={transStepIndex}
            status={transStatus}
            language={selectedLanguage}
            isLargeText={isLargeText}
            cancelLabel={progressStrings.cancel}
            onCancel={handleCancelTranslation}
          />
        )}

        {/* Offline Glossary Banner when uncached free text waits for internet */}
        {hasOfflinePendingItems && (
          <div className="p-3 bg-[#FEF3C7] border border-[#B45309]/25 rounded-[16px] text-[12px] text-[#B45309] flex items-center gap-2">
            <WifiOff className="w-4 h-4 text-[#B45309] shrink-0" strokeWidth={1.75} />
            <span>{ui.offlineBanner}</span>
          </div>
        )}

        {/* Clear Error with Retry if Online Translation Failed */}
        {loadError && (
          <div className="p-3 bg-[#FEE2E2] border border-[#B91C1C]/25 rounded-[16px] text-[12px] text-[#B91C1C] flex items-start justify-between gap-2">
            <div className="flex items-start gap-2">
              <AlertCircle className="w-4 h-4 text-[#B91C1C] shrink-0 mt-0.5" strokeWidth={1.75} />
              <div>
                <span className="font-semibold block">{ui.onlineErrorTitle}</span>
                <span className="font-sans">{loadError}</span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => loadTranslations(selectedLanguage)}
              className="px-3 py-1.5 bg-[#B91C1C] text-white rounded-[12px] font-semibold text-[11px] shrink-0 flex items-center gap-1"
            >
              <RefreshCw className="w-3 h-3" strokeWidth={1.75} />
              <span>{ui.retry}</span>
            </button>
          </div>
        )}

        {/* Localized Prescription Metadata Overview — Neutral #F1F4F2/#5A6B68 badge */}
        <div className="p-4 bg-[#FFFFFF] border border-[#E4E8E5] rounded-[16px] text-[13px] space-y-2 text-[#111817]">
          <div className="flex justify-between items-center font-semibold text-[#111817] pb-2 border-b border-[#E4E8E5]">
            <span>{ui.summaryTitle}</span>
            <span className="text-[11px] font-semibold text-[#5A6B68] bg-[#F1F4F2] px-2.5 py-0.5 rounded-[9999px] tabular-nums">
              {ui.medicinesCount(medicines.length)}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-3 text-[13px] pt-1">
            <div>
              <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#5A6B68] block">
                {ui.patientProfile}
              </span>
              <span className="font-semibold text-[#111817]">
                {patientProfile?.name || prescription.patientName || 'Me'}
              </span>
            </div>
            <div>
              <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#5A6B68] block">
                {ui.visitDate}
              </span>
              <span className="font-semibold text-[#111817] font-sans whitespace-nowrap tabular-nums" dir="ltr">
                {formatHumanDate(prescription.prescriptionDate)}
              </span>
            </div>
            {prescription.doctorName && (
              <div>
                <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#5A6B68] block">
                  {ui.doctorLabel}
                </span>
                <span className="font-semibold text-[#111817]">{prescription.doctorName}</span>
              </div>
            )}
            {prescription.clinic && (
              <div>
                <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#5A6B68] block">
                  {ui.clinicLabel}
                </span>
                <span className="font-semibold text-[#111817]">{prescription.clinic}</span>
              </div>
            )}
          </div>
        </div>

        {/* Translated Doctor's Notes & Follow-Up Advice */}
        {(rxTexts.followUpText || rxTexts.notesText) && (
          <div className="p-4 bg-[#FFFFFF] border border-[#E4E8E5] rounded-[16px] space-y-3">
            {rxTexts.followUpText && (
              <div className="space-y-1">
                <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#5A6B68] flex items-center gap-1.5">
                  <CalendarClock className="w-3.5 h-3.5 text-[#5A6B68]" strokeWidth={1.75} />
                  <span>{ui.followUpLabel}</span>
                </div>
                <div
                  className={`font-semibold text-[#111817] ${
                    isLargeText ? 'text-[16px]' : 'text-[14px]'
                  }`}
                >
                  {rxTexts.followUpText}
                </div>
                {rxTexts.followUpNumberWarning && prescription.followUpText && (
                  <div className="p-2.5 bg-[#FEF3C7] border border-[#B45309]/25 rounded-[12px] text-[12px] text-[#B45309]">
                    <span className="font-semibold flex items-center gap-1">
                      <AlertTriangle className="w-3.5 h-3.5 text-[#B45309]" strokeWidth={1.75} />
                      {ui.checkTranslationWarning}
                    </span>
                    <span dir="ltr" className="font-sans block mt-0.5 text-[#111817]">
                      {prescription.followUpText}
                    </span>
                  </div>
                )}
              </div>
            )}

            {rxTexts.notesText && (
              <div className="space-y-1 pt-1 border-t border-slate-100 first:border-t-0 first:pt-0">
                <div className="text-[11px] font-bold text-slate-500">{ui.notesLabel}</div>
                <div
                  className={`text-slate-800 font-medium leading-relaxed ${
                    isLargeText ? 'text-sm' : 'text-xs'
                  }`}
                >
                  {rxTexts.notesText}
                </div>
                {rxTexts.notesPendingOffline && isOfflineNow && langCode !== 'en' && (
                  <div className="text-[10px] text-amber-700">{ui.offlineNotePending}</div>
                )}
                {rxTexts.notesNumberWarning && (
                  <div className="text-[10px] text-amber-800 font-bold flex items-center gap-1">
                    <AlertTriangle className="w-3 h-3 text-amber-600" />
                    <span>{ui.checkTranslationWarning}</span>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* Medicines List Rendered with MedicineTranslationCard */}
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-bold text-slate-800">{ui.medicationsSectionTitle}</h3>
          </div>

          {medicines.map((med) => (
            <MedicineTranslationCard
              key={med.id}
              medicine={med}
              translation={translations[med.id]}
              targetLanguage={selectedLanguage}
              isLargeText={isLargeText}
              isPendingTranslation={pendingItemIds.includes(med.id)}
              hasVoiceForLanguage={voiceAvailable}
              onSpeak={handleSpeak}
              speakingItemId={speakingItemId}
              onEditMedicine={onEditMedicine ? (m) => setEditingMedicine(m) : undefined}
              onRetryTranslation={() => loadTranslations(selectedLanguage)}
            />
          ))}
        </div>
      </div>

      {/* Edit Medicine Modal (triggers cache invalidation in IndexedDB) */}
      <ManualMedicineModal
        isOpen={!!editingMedicine}
        userId={prescription.userId}
        profileId={prescription.profileId}
        prescriptionId={prescription.id}
        initialMedicine={editingMedicine}
        langCode={selectedLanguage.code}
        onClose={() => setEditingMedicine(null)}
        onMedicineAdded={async (updatedMed) => {
          if (onEditMedicine) {
            await onEditMedicine(updatedMed);
          }
          setEditingMedicine(null);
        }}
      />

      {/* Localized Statutory Medical Footer with full bottom safe-area clearance */}
      <div
        className="px-4 pt-3 bg-[#F7F8F6] border-t border-[#E4E8E5] shrink-0"
        style={{ paddingBottom: 'calc(16px + env(safe-area-inset-bottom))' }}
      >
        <div className="p-3 bg-[#F1F4F2] border border-[#E4E8E5] rounded-[16px] flex items-start gap-2 text-[12px] text-[#5A6B68]">
          <Info className="w-4 h-4 text-[#5A6B68] shrink-0 mt-0.5" strokeWidth={1.75} />
          <span>{ui.disclaimer}</span>
        </div>
      </div>
    </div>
  );
};
