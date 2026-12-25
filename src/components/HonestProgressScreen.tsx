import React, { useEffect, useState } from 'react';
import { AlertTriangle, Clock, RefreshCw } from 'lucide-react';
import { LanguageConfig } from '../data/translations';
import { HeroRing } from './ui/HeroRing';
import { CoachLine } from './ui/CoachLine';

export type HonestProgressStatus = 'running' | 'slow' | 'retrying' | 'error' | 'complete';

export interface HonestProgressScreenProps {
  title: string;
  subtitle: string;
  progress: number; // 0 to 100
  steps: string[];
  currentStepIndex: number; // 0-indexed
  status: HonestProgressStatus;
  errorMessage?: string;
  thumbnailBase64?: string;
  tips?: string[];
  language: LanguageConfig;
  isLargeText?: boolean;
  compact?: boolean;
  cancelLabel: string;
  retryLabel?: string;
  enterManuallyLabel?: string;
  saveForLaterLabel?: string;
  onCancel?: () => void;
  onRetry?: () => void;
  onEnterManually?: () => void;
  onSaveForLater?: () => void;
  onConfigureAi?: () => void;
  configureAiLabel?: string;
}

/**
 * Reading Progress Screen — locked Data genre:
 * 1 centered spring-animated Hero Progress Ring (`tabular-nums` rolling `%`) in #0F6E63
 * paired with 1 plain-English live status line below (no horizontal bar, no blue spinner,
 * no duplicated status text).
 */
export const HonestProgressScreen: React.FC<HonestProgressScreenProps> = ({
  title,
  subtitle,
  progress,
  steps,
  currentStepIndex,
  status,
  errorMessage,
  tips = [],
  language,
  isLargeText = false,
  compact = false,
  cancelLabel,
  retryLabel = 'Retry',
  enterManuallyLabel = 'Enter manually',
  saveForLaterLabel = 'Save and read later',
  onCancel,
  onRetry,
  onEnterManually,
  onSaveForLater,
  onConfigureAi,
  configureAiLabel = 'Add Gemini API Key (or Server URL)',
}) => {
  const [tipIndex, setTipIndex] = useState(0);
  const [tipVisible, setTipVisible] = useState(true);
  const [reducedMotion, setReducedMotion] = useState(false);

  const isRtl = language.isRtl;
  const isError = status === 'error';
  const isComplete = status === 'complete';
  const isRetrying = status === 'retrying';

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setReducedMotion(mq.matches);
    const handler = (e: MediaQueryListEvent) => setReducedMotion(e.matches);
    mq.addEventListener?.('change', handler);
    return () => mq.removeEventListener?.('change', handler);
  }, []);

  useEffect(() => {
    if (!tips || tips.length <= 1 || isError || isComplete) return;
    let fadeTimeout: ReturnType<typeof setTimeout> | null = null;
    const interval = setInterval(() => {
      if (reducedMotion) {
        setTipIndex((prev) => (prev + 1) % tips.length);
      } else {
        setTipVisible(false);
        fadeTimeout = setTimeout(() => {
          setTipIndex((prev) => (prev + 1) % tips.length);
          setTipVisible(true);
        }, 200);
      }
    }, 4000);
    return () => {
      clearInterval(interval);
      if (fadeTimeout) clearTimeout(fadeTimeout);
    };
  }, [tips, isError, isComplete, reducedMotion]);

  const clamped = Math.max(0, Math.min(100, progress));
  const roundedPercent = Math.round(clamped);
  const displayPercent = isComplete ? 100 : roundedPercent;

  // Single live status line (never duplicated between subtitle and checklist)
  const liveStatusLine = isError
    ? errorMessage || subtitle
    : subtitle || steps[Math.min(Math.max(0, currentStepIndex), Math.max(0, steps.length - 1))] || '';

  const ringTone = isError ? 'danger' : isComplete ? 'good' : isRetrying ? 'warn' : 'accent';
  const ringLabel = isError ? 'PAUSED' : isComplete ? 'READY' : isRetrying ? 'RETRYING' : 'READING';

  return (
    <div
      dir={isRtl ? 'rtl' : 'ltr'}
      style={{
        fontFamily: language.fontFamily,
        paddingBottom: compact ? undefined : 'max(64px, calc(24px + env(safe-area-inset-bottom)))',
      }}
      className={
        compact
          ? 'w-full bg-[#FFFFFF] border border-[#E4E8E5] rounded-[16px] p-4 space-y-4'
          : 'flex-1 min-h-full bg-[#F7F8F6] flex flex-col items-center justify-center px-4 pt-[max(16px,env(safe-area-inset-top))] overflow-y-auto'
      }
    >
      {/* Screen reader polite region: announces state/step changes only */}
      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {liveStatusLine}
      </div>

      <div
        className={
          compact
            ? 'w-full flex flex-col items-center text-center space-y-4'
            : 'w-full max-w-md bg-[#FFFFFF] border border-[#E4E8E5] rounded-[16px] p-6 flex flex-col items-center text-center space-y-6'
        }
      >
        <h2
          className={`font-semibold text-[#111817] tracking-[-0.02em] leading-snug ${
            isLargeText ? 'text-[22px]' : 'text-[17px]'
          }`}
        >
          {title}
        </h2>

        {/* 1 Centered Spring-Animated Hero Progress Ring */}
        <HeroRing
          value={displayPercent}
          max={100}
          size={compact ? 136 : 184}
          strokeWidth={compact ? 12 : 14}
          tone={ringTone}
          suffix="%"
          label={ringLabel}
          ariaLabel={`${displayPercent}% — ${liveStatusLine}`}
        />

        {/* 1 Plain-English Live Status Line */}
        <CoachLine
          tone={isError ? 'danger' : isComplete ? 'good' : isRetrying ? 'warn' : 'neutral'}
          className={`max-w-xs ${isLargeText ? 'text-[16px]' : 'text-[15px]'}`}
        >
          {liveStatusLine}
        </CoachLine>

        {/* Minimal Teal Step Indicator Dots (no duplicate step text, no blue spinner) */}
        {!isError && !isComplete && steps.length > 1 && (
          <div className="flex items-center justify-center gap-2" aria-hidden="true">
            {steps.map((_, idx) => {
              const isActive = idx <= currentStepIndex;
              const isCurrent = idx === currentStepIndex;
              return (
                <span
                  key={idx}
                  className={`h-1.5 rounded-[9999px] transition-all duration-300 ${
                    isCurrent
                      ? 'w-6 bg-[#0F6E63]'
                      : isActive
                      ? 'w-2 bg-[#0F6E63]/50'
                      : 'w-2 bg-[#E4E8E5]'
                  }`}
                />
              );
            })}
          </div>
        )}

        {/* Error Recovery Actions */}
        {isError ? (
          <div className="w-full space-y-2 pt-2">
            {onConfigureAi && (
              <button
                type="button"
                onClick={onConfigureAi}
                className="w-full min-h-[44px] px-4 py-2 bg-[#0F6E63] hover:bg-[#0B5A51] text-white rounded-[16px] font-semibold text-[15px] flex items-center justify-center gap-2 transition-colors"
              >
                <AlertTriangle className="w-4 h-4" strokeWidth={1.75} />
                <span>{configureAiLabel}</span>
              </button>
            )}

            {onRetry && (
              <button
                type="button"
                onClick={onRetry}
                className="w-full min-h-[44px] px-4 py-2 bg-[#0F6E63] hover:bg-[#0B5A51] text-white rounded-[16px] font-semibold text-[15px] flex items-center justify-center gap-2 transition-colors"
              >
                <RefreshCw className="w-4 h-4" strokeWidth={1.75} />
                <span>{retryLabel}</span>
              </button>
            )}

            <div className="grid grid-cols-2 gap-2">
              {onEnterManually && (
                <button
                  type="button"
                  onClick={onEnterManually}
                  className="min-h-[44px] px-3 py-2 bg-[#F1F4F2] hover:bg-[#E4E8E5] text-[#111817] rounded-[16px] font-semibold text-[14px] transition-colors"
                >
                  {enterManuallyLabel}
                </button>
              )}

              {onSaveForLater && (
                <button
                  type="button"
                  onClick={onSaveForLater}
                  className="min-h-[44px] px-3 py-2 bg-[#E7F3F1] text-[#0F6E63] rounded-[16px] font-semibold text-[14px] transition-colors"
                >
                  {saveForLaterLabel}
                </button>
              )}
            </div>
          </div>
        ) : (
          tips.length > 0 &&
          !isComplete && (
            <div className="w-full pt-4 border-t border-[#E4E8E5] min-h-[40px] flex items-center justify-center">
              <p
                className={`text-[#5A6B68] leading-snug ${
                  isLargeText ? 'text-[14px]' : 'text-[13px]'
                } ${reducedMotion ? '' : 'transition-opacity duration-200'}`}
                style={{ opacity: tipVisible ? 1 : 0 }}
              >
                {tips[tipIndex % tips.length]}
              </p>
            </div>
          )
        )}

        {onCancel && !isComplete && (
          <button
            type="button"
            onClick={onCancel}
            className="min-h-[44px] px-6 text-[14px] font-semibold text-[#5A6B68] hover:text-[#111817] hover:bg-[#F1F4F2] rounded-[16px] transition-colors"
          >
            {cancelLabel}
          </button>
        )}
      </div>
    </div>
  );
};

interface OfflineQueuedConfirmationProps {
  title: string;
  description: string;
  doneLabel: string;
  thumbnailBase64?: string;
  language: LanguageConfig;
  isLargeText?: boolean;
  onDone: () => void;
}

export const OfflineQueuedConfirmation: React.FC<OfflineQueuedConfirmationProps> = ({
  title,
  description,
  doneLabel,
  thumbnailBase64,
  language,
  isLargeText = false,
  onDone,
}) => {
  return (
    <div
      dir={language.isRtl ? 'rtl' : 'ltr'}
      style={{
        fontFamily: language.fontFamily,
        paddingBottom: 'max(64px, calc(24px + env(safe-area-inset-bottom)))',
      }}
      className="flex-1 min-h-full bg-[#F7F8F6] flex flex-col items-center justify-center px-4 pt-[max(16px,env(safe-area-inset-top))]"
    >
      <div className="w-full max-w-md bg-[#FFFFFF] border border-[#E4E8E5] rounded-[16px] p-6 text-center space-y-4">
        {thumbnailBase64 && (
          <div className="w-24 h-24 rounded-[16px] overflow-hidden border border-[#E4E8E5] mx-auto">
            <img
              src={thumbnailBase64}
              alt="Saved prescription"
              className="w-full h-full object-cover"
            />
          </div>
        )}

        <div className="w-12 h-12 rounded-[16px] bg-[#FEF3C7] text-[#B45309] flex items-center justify-center mx-auto">
          <Clock className="w-6 h-6" strokeWidth={1.75} />
        </div>

        <div className="space-y-2">
          <h2 className={`font-semibold text-[#111817] ${isLargeText ? 'text-[22px]' : 'text-[17px]'}`}>
            {title}
          </h2>
          <p className={`text-[#5A6B68] leading-relaxed ${isLargeText ? 'text-[15px]' : 'text-[14px]'}`}>
            {description}
          </p>
        </div>

        <button
          type="button"
          onClick={onDone}
          className="w-full min-h-[44px] bg-[#0F6E63] hover:bg-[#0B5A51] text-white font-semibold rounded-[16px] text-[15px] transition-colors"
        >
          {doneLabel}
        </button>
      </div>
    </div>
  );
};
