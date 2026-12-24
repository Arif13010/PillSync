import React, { useEffect, useRef, useState } from 'react';
import { ArrowRight, Camera, Maximize2, RotateCw, X } from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import { CropRect, ImageAnalysisService, clampCropRect } from '../services/imageAnalysis';
import { SPRING_CONFIG } from './ui/RollingNumber';

type DragMode = 'move' | 'tl' | 'tr' | 'bl' | 'br' | null;

interface PrescriptionCropModalProps {
  isOpen: boolean;
  imageBase64: string;
  initialCropRect?: CropRect | null;
  onCancel: () => void;
  onRotate: () => void;
  onConfirmCrop: (cropRect: CropRect) => void;
}

/**
 * Interactive Mobile-First Prescription Crop Step.
 * - `#F7F8F6` warm clinical surface, `#0F6E63` draggable corner handles
 * - 1-tap `Auto-Fit Page` (detects bright paper against dark table margins)
 * - 1-tap `Rotate 90°`
 * - Ensures the prescription paper fills 90%+ of the cropped image sent to Gemini.
 */
export const PrescriptionCropModal: React.FC<PrescriptionCropModalProps> = ({
  isOpen,
  imageBase64,
  initialCropRect = null,
  onCancel,
  onRotate,
  onConfirmCrop,
}) => {
  const prefersReduced = useReducedMotion();
  const stageRef = useRef<HTMLDivElement | null>(null);
  const [crop, setCrop] = useState<CropRect>(
    initialCropRect ? clampCropRect(initialCropRect) : { x: 0.05, y: 0.05, width: 0.9, height: 0.9 }
  );
  const [isAutoFitting, setIsAutoFitting] = useState(false);
  const dragStateRef = useRef<{
    mode: DragMode;
    startX: number;
    startY: number;
    startCrop: CropRect;
    stageW: number;
    stageH: number;
  }>({
    mode: null,
    startX: 0,
    startY: 0,
    startCrop: { x: 0.05, y: 0.05, width: 0.9, height: 0.9 },
    stageW: 1,
    stageH: 1,
  });

  useEffect(() => {
    if (!isOpen || !imageBase64) return;
    if (initialCropRect) {
      setCrop(clampCropRect(initialCropRect));
      return;
    }
    let cancelled = false;
    setIsAutoFitting(true);
    ImageAnalysisService.autoDetectPaperBounds(imageBase64)
      .then((rect) => {
        if (!cancelled) setCrop(clampCropRect(rect));
      })
      .catch(() => {
        if (!cancelled) setCrop({ x: 0.05, y: 0.05, width: 0.9, height: 0.9 });
      })
      .finally(() => {
        if (!cancelled) setIsAutoFitting(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isOpen, imageBase64, initialCropRect]);

  if (!isOpen || !imageBase64) return null;

  const handleAutoFit = async () => {
    setIsAutoFitting(true);
    try {
      const detected = await ImageAnalysisService.autoDetectPaperBounds(imageBase64);
      setCrop(clampCropRect(detected));
    } finally {
      setIsAutoFitting(false);
    }
  };

  const startDrag = (mode: DragMode, e: React.PointerEvent) => {
    e.stopPropagation();
    const stageEl = stageRef.current;
    if (!stageEl) return;
    const bounds = stageEl.getBoundingClientRect();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    dragStateRef.current = {
      mode,
      startX: e.clientX,
      startY: e.clientY,
      startCrop: crop,
      stageW: Math.max(1, bounds.width),
      stageH: Math.max(1, bounds.height),
    };
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const st = dragStateRef.current;
    if (!st.mode) return;
    const dx = (e.clientX - st.startX) / st.stageW;
    const dy = (e.clientY - st.startY) / st.stageH;
    const c = st.startCrop;
    const minS = 0.2;

    if (st.mode === 'move') {
      setCrop(clampCropRect({ ...c, x: c.x + dx, y: c.y + dy }, minS));
      return;
    }

    let left = c.x;
    let top = c.y;
    let right = c.x + c.width;
    let bottom = c.y + c.height;

    if (st.mode === 'tl' || st.mode === 'bl') {
      left = Math.max(0, Math.min(right - minS, c.x + dx));
    }
    if (st.mode === 'tr' || st.mode === 'br') {
      right = Math.min(1, Math.max(left + minS, c.x + c.width + dx));
    }
    if (st.mode === 'tl' || st.mode === 'tr') {
      top = Math.max(0, Math.min(bottom - minS, c.y + dy));
    }
    if (st.mode === 'bl' || st.mode === 'br') {
      bottom = Math.min(1, Math.max(top + minS, c.y + c.height + dy));
    }

    setCrop(
      clampCropRect(
        {
          x: left,
          y: top,
          width: right - left,
          height: bottom - top,
        },
        minS
      )
    );
  };

  const stopDrag = () => {
    dragStateRef.current.mode = null;
  };

  const cropAreaPct = Math.round(crop.width * crop.height * 100);
  const handleClass =
    'absolute w-8 h-8 -m-4 flex items-center justify-center touch-none cursor-grab active:cursor-grabbing z-20';

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-[#F7F8F6] text-[#111817]"
      role="dialog"
      aria-modal="true"
      aria-label="Crop prescription paper"
    >
      {/* Top Header */}
      <div className="px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-3 bg-[#FFFFFF] border-b border-[#E4E8E5] flex items-center justify-between gap-2 shrink-0">
        <div className="min-w-0">
          <span className="ps-metric-label text-[#5A6B68] block">STEP 1 · FRAME PAGE</span>
          <h3 className="text-[17px] font-semibold text-[#111817] leading-tight truncate">
            Crop Prescription
          </h3>
        </div>
        <button
          type="button"
          onClick={onCancel}
          aria-label="Cancel crop"
          className="w-9 h-9 rounded-[9999px] bg-[#F7F8F6] border border-[#E4E8E5] text-[#5A6B68] hover:text-[#111817] flex items-center justify-center shrink-0"
        >
          <X className="w-5 h-5" strokeWidth={1.75} />
        </button>
      </div>

      {/* Edge-to-Edge Interactive Crop Canvas */}
      <div className="flex-1 min-h-0 p-4 flex flex-col items-center justify-center overflow-hidden gap-3">
        <div className="flex items-center justify-between w-full max-w-md gap-2">
          <span className="text-[13px] text-[#5A6B68] leading-snug">
            Pull the green corners tight around the paper.
          </span>
          <span
            className="text-[11px] font-semibold px-2.5 py-1 rounded-[9999px] bg-[#F1F4F2] text-[#5A6B68] tabular-nums shrink-0"
          >
            {cropAreaPct}% kept
          </span>
        </div>

        <motion.div
          initial={prefersReduced ? false : { opacity: 0, scale: 0.98 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={prefersReduced ? { duration: 0 } : { type: 'spring', ...SPRING_CONFIG }}
          className="relative flex-1 min-h-0 w-full max-w-md flex items-center justify-center"
        >
          <div
            ref={stageRef}
            onPointerMove={onPointerMove}
            onPointerUp={stopDrag}
            onPointerCancel={stopDrag}
            className="relative inline-block max-w-full max-h-full select-none touch-none rounded-[16px] overflow-hidden border border-[#E4E8E5] bg-[#111817]"
          >
            <img
              src={imageBase64}
              alt="Prescription to crop"
              draggable={false}
              className="block max-w-full max-h-[60vh] w-auto h-auto object-contain pointer-events-none"
            />

            {/* Dimmed outside scrim via 4 edge masks */}
            <div
              className="absolute inset-x-0 top-0 bg-[#111817]/60 pointer-events-none"
              style={{ height: `${crop.y * 100}%` }}
            />
            <div
              className="absolute inset-x-0 bottom-0 bg-[#111817]/60 pointer-events-none"
              style={{ height: `${(1 - crop.y - crop.height) * 100}%` }}
            />
            <div
              className="absolute left-0 bg-[#111817]/60 pointer-events-none"
              style={{
                top: `${crop.y * 100}%`,
                height: `${crop.height * 100}%`,
                width: `${crop.x * 100}%`,
              }}
            />
            <div
              className="absolute right-0 bg-[#111817]/60 pointer-events-none"
              style={{
                top: `${crop.y * 100}%`,
                height: `${crop.height * 100}%`,
                width: `${(1 - crop.x - crop.width) * 100}%`,
              }}
            />

            {/* Active Crop Box */}
            <div
              onPointerDown={(e) => startDrag('move', e)}
              className="absolute border-2 border-[#0F6E63] cursor-move touch-none"
              style={{
                left: `${crop.x * 100}%`,
                top: `${crop.y * 100}%`,
                width: `${crop.width * 100}%`,
                height: `${crop.height * 100}%`,
              }}
            >
              {/* Subtle rule-of-thirds guides */}
              <div className="absolute inset-x-0 top-1/3 border-t border-white/30 pointer-events-none" />
              <div className="absolute inset-x-0 top-2/3 border-t border-white/30 pointer-events-none" />
              <div className="absolute inset-y-0 left-1/3 border-l border-white/30 pointer-events-none" />
              <div className="absolute inset-y-0 left-2/3 border-l border-white/30 pointer-events-none" />

              {/* 4 Corner Handles (#0F6E63) */}
              <button
                type="button"
                aria-label="Top left handle"
                onPointerDown={(e) => startDrag('tl', e)}
                className={`${handleClass} top-0 left-0`}
              >
                <span className="w-5 h-5 rounded-tl-[8px] border-t-4 border-l-4 border-[#0F6E63] bg-white/80" />
              </button>
              <button
                type="button"
                aria-label="Top right handle"
                onPointerDown={(e) => startDrag('tr', e)}
                className={`${handleClass} top-0 right-0`}
              >
                <span className="w-5 h-5 rounded-tr-[8px] border-t-4 border-r-4 border-[#0F6E63] bg-white/80" />
              </button>
              <button
                type="button"
                aria-label="Bottom left handle"
                onPointerDown={(e) => startDrag('bl', e)}
                className={`${handleClass} bottom-0 left-0`}
              >
                <span className="w-5 h-5 rounded-bl-[8px] border-b-4 border-l-4 border-[#0F6E63] bg-white/80" />
              </button>
              <button
                type="button"
                aria-label="Bottom right handle"
                onPointerDown={(e) => startDrag('br', e)}
                className={`${handleClass} bottom-0 right-0`}
              >
                <span className="w-5 h-5 rounded-br-[8px] border-b-4 border-r-4 border-[#0F6E63] bg-white/80" />
              </button>
            </div>
          </div>
        </motion.div>

        {/* 1-Tap Utility Pills: Auto-Fit Page + Rotate 90° */}
        <div className="flex items-center justify-center gap-2 shrink-0">
          <button
            type="button"
            disabled={isAutoFitting}
            onClick={handleAutoFit}
            className="h-11 px-4 rounded-[9999px] bg-[#E7F3F1] text-[#0F6E63] border border-[#0F6E63]/20 text-[13px] font-semibold inline-flex items-center gap-1.5 transition-colors disabled:opacity-60"
          >
            <Maximize2 className="w-4 h-4" strokeWidth={1.75} />
            <span>{isAutoFitting ? 'Fitting…' : 'Auto-Fit Page'}</span>
          </button>

          <button
            type="button"
            onClick={onRotate}
            className="h-11 px-4 rounded-[9999px] bg-[#FFFFFF] text-[#111817] border border-[#E4E8E5] hover:border-[#0F6E63] text-[13px] font-semibold inline-flex items-center gap-1.5 transition-colors"
          >
            <RotateCw className="w-4 h-4 text-[#5A6B68]" strokeWidth={1.75} />
            <span>Rotate 90°</span>
          </button>
        </div>
      </div>

      {/* Compact Sticky Footer with safe-area-inset-bottom */}
      <div
        className="px-4 pt-3 bg-[#FFFFFF] border-t border-[#E4E8E5] flex gap-2 shrink-0"
        style={{ paddingBottom: 'calc(16px + env(safe-area-inset-bottom))' }}
      >
        <button
          type="button"
          onClick={onCancel}
          className="h-12 px-4 bg-[#F7F8F6] border border-[#E4E8E5] hover:border-[#0F6E63] text-[#111817] font-semibold rounded-[16px] text-[15px] inline-flex items-center justify-center gap-2 shrink-0"
        >
          <Camera className="w-5 h-5" strokeWidth={1.75} />
          <span>Retake</span>
        </button>

        <button
          type="button"
          onClick={() => onConfirmCrop(crop)}
          className="flex-1 h-12 bg-[#0F6E63] hover:bg-[#0B5A51] text-white font-semibold rounded-[16px] text-[15px] inline-flex items-center justify-center gap-2 transition-colors"
        >
          <span>Use Crop</span>
          <ArrowRight className="w-5 h-5" strokeWidth={1.75} />
        </button>
      </div>
    </div>
  );
};
