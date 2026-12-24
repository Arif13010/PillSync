import React from 'react';
import { ArrowRight, Camera, RotateCw, X } from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import { QualityAnalysisResult } from '../services/imageAnalysis';
import { RollingNumber, SPRING_CONFIG } from './ui/RollingNumber';

interface QualityCheckModalProps {
  isOpen: boolean;
  imageBase64: string;
  analysis: QualityAnalysisResult | null;
  onRetake: () => void;
  onRotate: () => void;
  onProceed: () => void;
}

function computeReadabilityScore(analysis: QualityAnalysisResult): number {
  const sharpness = Math.max(0, Math.min(100, analysis.sharpnessScore));
  // Ideal luminance roughly 105–215
  const lum = analysis.averageLuminance;
  const lightScore =
    lum >= 100 && lum <= 220
      ? 100
      : lum < 100
      ? Math.max(20, Math.round((lum / 100) * 100))
      : Math.max(40, Math.round(100 - ((lum - 220) / 35) * 60));
  const minDim = Math.min(analysis.width, analysis.height);
  const resScore = minDim >= 800 ? 100 : minDim >= 500 ? 80 : 45;
  return Math.round(sharpness * 0.55 + lightScore * 0.3 + resScore * 0.15);
}

/**
 * Photo Quality Check — 1 hero Readability Ring paired with 1 plain-English coach verdict.
 */
export const QualityCheckModal: React.FC<QualityCheckModalProps> = ({
  isOpen,
  imageBase64,
  analysis,
  onRetake,
  onRotate,
  onProceed,
}) => {
  const prefersReduced = useReducedMotion();
  if (!isOpen || !analysis) return null;

  const hasIssues = analysis.isBlurry || analysis.isDark || analysis.isLowRes;
  const readability = computeReadabilityScore(analysis);
  const ringColor = hasIssues
    ? readability < 50
      ? '#B91C1C'
      : '#B45309'
    : '#15803D';

  const coachVerdict = hasIssues
    ? "The dosage line looks hard to read. Retake under steady light — we won't guess on milligrams."
    : 'Scan clarity looks sharp and evenly lit. Ready to read your prescription.';

  const size = 144;
  const strokeWidth = 12;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const targetOffset = circumference * (1 - readability / 100);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-4 bg-[#111817]/50 pb-[max(1rem,env(safe-area-inset-bottom))]"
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
            <span className="ps-metric-label text-[#5A6B68] block">SCAN CLARITY</span>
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

        {/* 1 Hero Readability Ring + Coach Verdict */}
        <div className="bg-[#FFFFFF] border border-[#E4E8E5] rounded-[16px] p-6 flex flex-col items-center text-center space-y-4">
          <div
            className="relative inline-flex items-center justify-center select-none"
            style={{ width: size, height: size }}
            role="img"
            aria-label={`${readability}% readable`}
          >
            <svg width={size} height={size} className="-rotate-90">
              <circle
                cx={size / 2}
                cy={size / 2}
                r={radius}
                fill="none"
                stroke="#E4E8E5"
                strokeWidth={strokeWidth}
              />
              <motion.circle
                cx={size / 2}
                cy={size / 2}
                r={radius}
                fill="none"
                stroke={ringColor}
                strokeWidth={strokeWidth}
                strokeLinecap="round"
                strokeDasharray={circumference}
                initial={
                  prefersReduced
                    ? { strokeDashoffset: targetOffset }
                    : { strokeDashoffset: circumference }
                }
                animate={{ strokeDashoffset: targetOffset }}
                transition={prefersReduced ? { duration: 0 } : { type: 'spring', ...SPRING_CONFIG }}
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center">
              <RollingNumber
                value={readability}
                suffix="%"
                className="text-[36px] font-bold tracking-[-0.03em] text-[#111817]"
              />
              <span className="ps-metric-label text-[#5A6B68] mt-1">
                {hasIssues ? 'CHECK' : 'CLEAR'}
              </span>
            </div>
          </div>

          <p className="ps-body-brief text-[#111817]">{coachVerdict}</p>
        </div>

        {/* Compact Preview + Rotate */}
        <div className="relative bg-[#111817] rounded-[16px] overflow-hidden h-40 flex items-center justify-center border border-[#E4E8E5]">
          <img
            src={imageBase64}
            alt="Captured prescription"
            className="max-h-full max-w-full object-contain"
          />
          <button
            type="button"
            onClick={onRotate}
            className="absolute bottom-2 right-2 h-9 px-3 bg-[#111817]/80 hover:bg-[#111817] text-white rounded-[16px] text-[12px] font-semibold inline-flex items-center gap-1"
            title="Rotate 90 degrees"
          >
            <RotateCw className="w-4 h-4" strokeWidth={1.75} />
            <span>Rotate</span>
          </button>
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
