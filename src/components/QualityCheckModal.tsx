import React from 'react';
import { ArrowRight, Camera, Crop, RotateCw, X } from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import { QualityAnalysisResult } from '../services/imageAnalysis';
import { HeroRing } from './ui/HeroRing';
import { CoachLine } from './ui/CoachLine';
import { SPRING_CONFIG } from './ui/RollingNumber';

interface QualityCheckModalProps {
  isOpen: boolean;
  imageBase64: string;
  analysis: QualityAnalysisResult | null;
  onRetake: () => void;
  onAdjustCrop?: () => void;
  onRotate: () => void;
  onProceed: () => void;
}

/**
 * Real Readability Gate — DESIGN.md Data genre:
 * Strictly 1 hero Readability Ring computed inside the cropped paper region ONLY
 * (never fake 100/100 from table edges) + 1 plain-English coach verdict.
 */
export const QualityCheckModal: React.FC<QualityCheckModalProps> = ({
  isOpen,
  imageBase64,
  analysis,
  onRetake,
  onAdjustCrop,
  onRotate,
  onProceed,
}) => {
  const prefersReduced = useReducedMotion();
  if (!isOpen || !analysis) return null;

  const hasIssues =
    analysis.isBlurry ||
    analysis.isDark ||
    analysis.isLowRes ||
    analysis.hasExcessBackground ||
    analysis.hasGlare ||
    analysis.hasLowContrast;
  const readability = analysis.readabilityScore;
  const ringTone = hasIssues
    ? readability < 50
      ? 'danger'
      : 'warn'
    : 'good';

  const ringLabel = hasIssues
    ? readability < 50
      ? 'LOW'
      : 'CHECK'
    : 'CLEAR';

  const coachVerdict = analysis.coachVerdict;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-4 bg-[#111817]/60 backdrop-blur-[2px]"
      style={{ paddingBottom: 'calc(16px + env(safe-area-inset-bottom))' }}
      role="dialog"
      aria-modal="true"
      aria-label="Scan clarity check"
    >
      <motion.div
        initial={prefersReduced ? false : { opacity: 0, y: 24 }}
        animate={{ opacity: 1, y: 0 }}
        transition={prefersReduced ? { duration: 0 } : { type: 'spring', ...SPRING_CONFIG }}
        className="w-full max-w-sm bg-[#F7F8F6] rounded-[16px] p-4 border border-[#E4E8E5] text-[#111817] flex flex-col max-h-[90vh] overflow-y-auto space-y-4"
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-2">
          <div>
            <span className="ps-metric-label text-[#5A6B68] block">READABILITY CHECK</span>
            <h3 className="text-[17px] font-semibold text-[#111817]">
              {hasIssues ? 'Worth a Closer Look' : 'Clear to Read'}
            </h3>
          </div>
          <button
            type="button"
            onClick={onRetake}
            aria-label="Close"
            className="w-9 h-9 rounded-[9999px] bg-[#FFFFFF] border border-[#E4E8E5] text-[#5A6B68] hover:text-[#111817] flex items-center justify-center shrink-0"
          >
            <X className="w-5 h-5" strokeWidth={1.75} />
          </button>
        </div>

        {/* 1 Hero Readability Ring + 1 Plain-English Coach Verdict */}
        <div className="bg-[#FFFFFF] border border-[#E4E8E5] rounded-[16px] p-6 flex flex-col items-center text-center space-y-4">
          <HeroRing
            value={readability}
            max={100}
            size={168}
            strokeWidth={12}
            tone={ringTone}
            suffix="%"
            label={ringLabel}
            ariaLabel={`${readability}% readable`}
          />
          <CoachLine tone={hasIssues ? (readability < 50 ? 'danger' : 'warn') : 'good'}>
            {coachVerdict}
          </CoachLine>
        </div>

        {/* Compact Cropped Preview + Rotate / Adjust Crop */}
        <div className="relative bg-[#111817] rounded-[16px] overflow-hidden h-40 flex items-center justify-center border border-[#E4E8E5]">
          <img
            src={imageBase64}
            alt="Cropped prescription preview"
            className="max-h-full max-w-full object-contain"
          />
          <div className="absolute bottom-2 right-2 flex items-center gap-1.5">
            {onAdjustCrop && (
              <button
                type="button"
                onClick={onAdjustCrop}
                className="h-9 px-3 bg-[#111817]/80 hover:bg-[#111817] text-white rounded-[16px] text-[12px] font-semibold inline-flex items-center gap-1"
                title="Adjust crop"
              >
                <Crop className="w-3.5 h-3.5" strokeWidth={1.75} />
                <span>Crop</span>
              </button>
            )}
            <button
              type="button"
              onClick={onRotate}
              className="h-9 px-3 bg-[#111817]/80 hover:bg-[#111817] text-white rounded-[16px] text-[12px] font-semibold inline-flex items-center gap-1"
              title="Rotate 90 degrees"
            >
              <RotateCw className="w-3.5 h-3.5" strokeWidth={1.75} />
              <span>Rotate</span>
            </button>
          </div>
        </div>

        {/* Actions */}
        <div className="flex gap-2">
          <button
            type="button"
            onClick={onRetake}
            className="flex-1 h-12 bg-[#FFFFFF] border border-[#E4E8E5] hover:border-[#0F6E63] text-[#111817] font-semibold rounded-[16px] text-[15px] inline-flex items-center justify-center gap-2 transition-colors"
          >
            <Camera className="w-5 h-5" strokeWidth={1.75} />
            <span>Retake</span>
          </button>

          <button
            type="button"
            onClick={onProceed}
            className={`flex-1 h-12 text-white font-semibold rounded-[16px] text-[15px] inline-flex items-center justify-center gap-2 transition-colors ${
              hasIssues
                ? 'bg-[#B45309] hover:bg-[#92400E]'
                : 'bg-[#0F6E63] hover:bg-[#0B5A51]'
            }`}
          >
            <span>{hasIssues ? 'Use Anyway' : 'Continue'}</span>
            <ArrowRight className="w-5 h-5" strokeWidth={1.75} />
          </button>
        </div>
      </motion.div>
    </div>
  );
};
