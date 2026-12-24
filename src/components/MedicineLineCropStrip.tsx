import React, { useEffect, useState } from 'react';
import { Crop } from 'lucide-react';

interface MedicineLineCropStripProps {
  imageBase64: string;
  box2d: number[];
  rawHandwritingText?: string | null;
  alt?: string;
}

/**
 * Renders a compact cropped strip of a single handwritten prescription line
 * using normalized Gemini `box_2d: [ymin, xmin, ymax, xmax]` (0-1000 scale).
 * Falls back gracefully during SSR or if the image cannot be cropped.
 */
export const MedicineLineCropStrip: React.FC<MedicineLineCropStripProps> = ({
  imageBase64,
  box2d,
  rawHandwritingText,
  alt = 'Cropped prescription line',
}) => {
  const [croppedDataUrl, setCroppedDataUrl] = useState<string | null>(null);

  const ymin = box2d[0];
  const xmin = box2d[1];
  const ymax = box2d[2];
  const xmax = box2d[3];

  const isValidBox =
    Array.isArray(box2d) &&
    box2d.length === 4 &&
    box2d.every((v) => typeof v === 'number' && Number.isFinite(v)) &&
    ymax > ymin &&
    xmax > xmin;

  useEffect(() => {
    if (!isValidBox || !imageBase64 || typeof document === 'undefined') {
      setCroppedDataUrl(null);
      return;
    }

    let cancelled = false;
    const img = new Image();
    img.onload = () => {
      if (cancelled) return;
      try {
        const w = img.naturalWidth || img.width;
        const h = img.naturalHeight || img.height;
        if (w <= 0 || h <= 0) return;

        // Slight breathing room around the detected line box
        const padX = 20;
        const padY = 14;
        const sx = Math.max(0, ((xmin - padX) / 1000) * w);
        const sy = Math.max(0, ((ymin - padY) / 1000) * h);
        const ex = Math.min(w, ((xmax + padX) / 1000) * w);
        const ey = Math.min(h, ((ymax + padY) / 1000) * h);
        const sw = Math.max(1, Math.round(ex - sx));
        const sh = Math.max(1, Math.round(ey - sy));

        const canvas = document.createElement('canvas');
        canvas.width = sw;
        canvas.height = sh;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        ctx.drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh);
        const url = canvas.toDataURL('image/jpeg', 0.9);
        if (!cancelled) {
          setCroppedDataUrl(url);
        }
      } catch {
        if (!cancelled) setCroppedDataUrl(null);
      }
    };
    img.onerror = () => {
      if (!cancelled) setCroppedDataUrl(null);
    };
    img.src = imageBase64;

    return () => {
      cancelled = true;
    };
  }, [imageBase64, isValidBox, ymin, xmin, ymax, xmax]);

  if (!isValidBox) return null;

  return (
    <div className="rounded-[12px] border border-[#E4E8E5] bg-[#F7F8F6] overflow-hidden">
      <div className="px-2.5 py-1 border-b border-[#E4E8E5] flex items-center justify-between gap-2">
        <span className="text-[10px] font-semibold uppercase tracking-[0.08em] text-[#5A6B68] inline-flex items-center gap-1">
          <Crop className="w-3 h-3 text-[#5A6B68]" strokeWidth={1.75} />
          <span>Cropped line</span>
        </span>
        {rawHandwritingText && (
          <span className="text-[11px] text-[#5A6B68] truncate max-w-[65%] tabular-nums">
            &ldquo;{rawHandwritingText}&rdquo;
          </span>
        )}
      </div>
      <div className="w-full min-h-[48px] max-h-[84px] flex items-center justify-center bg-[#FFFFFF] px-2 py-1.5">
        {croppedDataUrl ? (
          <img
            src={croppedDataUrl}
            alt={alt}
            className="max-h-[72px] w-full object-contain select-none"
          />
        ) : (
          <span className="text-[11px] text-[#5A6B68]">
            Line preview loading from photo&hellip;
          </span>
        )}
      </div>
    </div>
  );
};
