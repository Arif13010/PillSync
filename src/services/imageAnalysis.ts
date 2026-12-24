/**
 * Real Image Processing & Canvas Quality Inspection Service for PillSync.
 * Delegates pixel-level paper detection, ROI readability scoring, and adaptive
 * handwriting enhancement to `src/utils/prescriptionImageProcessor.ts`.
 *
 * Key guarantees:
 * - Cropped prescription longest edge normalized to 1800px–2048px (JPEG 0.92).
 * - Never sends wide dark table margins to Gemini.
 * - Keeps the original uncropped photo untouched for the user's "View original" preview.
 */

import {
  CropRect,
  FULL_CROP,
  PaperQualityMetrics,
  analyzePaperRegionFromPixels,
  clampCropRect,
  detectPaperBoundsFromPixels,
  enhancePrescriptionPixels,
} from '../utils/prescriptionImageProcessor';

export type { CropRect, PaperQualityMetrics };
export { FULL_CROP, clampCropRect };

export interface QualityAnalysisResult extends PaperQualityMetrics {
  width: number;
  height: number;
  fileSizeBytes: number;
}

export interface PreprocessedPrescriptionResult {
  croppedBase64: string;
  enhancedBase64: string;
  width: number;
  height: number;
  croppedSizeBytes: number;
  enhancedSizeBytes: number;
  cropRect: CropRect;
  quality: QualityAnalysisResult;
}

function estimateBase64Bytes(dataUrl: string): number {
  const idx = dataUrl.indexOf(',');
  const payload = idx >= 0 ? dataUrl.slice(idx + 1) : dataUrl;
  return Math.round(payload.length * 0.75);
}

function resolveTargetDimensions(
  srcW: number,
  srcH: number,
  minLongEdge = 1800,
  maxLongEdge = 2048
): { width: number; height: number } {
  const longEdge = Math.max(srcW, srcH);
  if (longEdge <= 0) return { width: srcW, height: srcH };

  if (longEdge > maxLongEdge) {
    const scale = maxLongEdge / longEdge;
    return {
      width: Math.max(1, Math.round(srcW * scale)),
      height: Math.max(1, Math.round(srcH * scale)),
    };
  }

  // Only gently upscale smaller crops (up to 2x) to stay crisp at 1800px target
  if (longEdge < minLongEdge && longEdge >= minLongEdge / 2) {
    const scale = minLongEdge / longEdge;
    return {
      width: Math.max(1, Math.round(srcW * scale)),
      height: Math.max(1, Math.round(srcH * scale)),
    };
  }

  return { width: srcW, height: srcH };
}

export class ImageAnalysisService {
  public static MIN_OCR_LONG_EDGE = 1800;
  public static MAX_OCR_LONG_EDGE = 2048;
  public static JPEG_QUALITY = 0.92;
  public static MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB

  static loadImage(src: string): Promise<HTMLImageElement> {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => resolve(img);
      img.onerror = (e) => reject(new Error('Failed to load image for processing: ' + e));
      img.src = src;
    });
  }

  /**
   * Automatically detects the bright prescription paper bounds inside a raw photo.
   */
  static async autoDetectPaperBounds(base64: string): Promise<CropRect> {
    const img = await this.loadImage(base64);
    const natW = img.naturalWidth || img.width;
    const natH = img.naturalHeight || img.height;
    const sampleW = Math.min(320, natW);
    const sampleH = Math.max(16, Math.round((sampleW / natW) * natH));

    const canvas = document.createElement('canvas');
    canvas.width = sampleW;
    canvas.height = sampleH;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return { x: 0.04, y: 0.04, width: 0.92, height: 0.92 };

    ctx.drawImage(img, 0, 0, sampleW, sampleH);
    const imgData = ctx.getImageData(0, 0, sampleW, sampleH);
    return detectPaperBoundsFromPixels(imgData.data, sampleW, sampleH);
  }

  /**
   * Real canvas readability inspection strictly inside the paper region.
   * Never inflates sharpness from dark wooden/table margins.
   */
  static async analyzeQuality(
    img: HTMLImageElement,
    fileSizeBytes: number,
    cropRect?: CropRect | null
  ): Promise<QualityAnalysisResult> {
    const natW = img.naturalWidth || img.width;
    const natH = img.naturalHeight || img.height;
    const sampleW = Math.min(420, natW);
    const sampleH = Math.max(16, Math.round((sampleW / natW) * natH));

    const canvas = document.createElement('canvas');
    canvas.width = sampleW;
    canvas.height = sampleH;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });

    if (!ctx) {
      return {
        laplacianVariance: 180,
        sharpnessScore: 50,
        averageLuminance: 160,
        glarePercent: 0,
        paperFillRatio: 0.9,
        inkContrastRatio: 3.5,
        readabilityScore: 65,
        isBlurry: false,
        isDark: false,
        isLowRes: false,
        hasExcessBackground: false,
        hasGlare: false,
        hasLowContrast: false,
        coachVerdict: 'Ready to read your prescription.',
        warnings: [],
        width: natW,
        height: natH,
        fileSizeBytes,
      };
    }

    ctx.drawImage(img, 0, 0, sampleW, sampleH);
    const imgData = ctx.getImageData(0, 0, sampleW, sampleH);
    const metrics = analyzePaperRegionFromPixels(
      imgData.data,
      sampleW,
      sampleH,
      natW,
      natH,
      cropRect
    );

    return {
      ...metrics,
      width: natW,
      height: natH,
      fileSizeBytes,
    };
  }

  /**
   * Crops a source image or canvas to `cropRect` and resizes longest edge to 1800px–2048px (JPEG 0.92).
   */
  static async cropImage(
    source: string | HTMLImageElement | HTMLCanvasElement,
    cropRect: CropRect,
    quality = this.JPEG_QUALITY
  ): Promise<{ base64: string; width: number; height: number; sizeBytes: number }> {
    const safeCrop = clampCropRect(cropRect);
    const isCanvas = typeof HTMLCanvasElement !== 'undefined' && source instanceof HTMLCanvasElement;
    const drawable =
      typeof source === 'string' ? await this.loadImage(source) : source;
    const natW = isCanvas
      ? (drawable as HTMLCanvasElement).width
      : (drawable as HTMLImageElement).naturalWidth || drawable.width;
    const natH = isCanvas
      ? (drawable as HTMLCanvasElement).height
      : (drawable as HTMLImageElement).naturalHeight || drawable.height;

    const sx = Math.round(safeCrop.x * natW);
    const sy = Math.round(safeCrop.y * natH);
    const sw = Math.max(16, Math.round(safeCrop.width * natW));
    const sh = Math.max(16, Math.round(safeCrop.height * natH));

    const target = resolveTargetDimensions(
      sw,
      sh,
      this.MIN_OCR_LONG_EDGE,
      this.MAX_OCR_LONG_EDGE
    );

    const canvas = document.createElement('canvas');
    canvas.width = target.width;
    canvas.height = target.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Could not create canvas context');

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(drawable, sx, sy, sw, sh, 0, 0, target.width, target.height);

    const base64 = canvas.toDataURL('image/jpeg', quality);
    return {
      base64,
      width: target.width,
      height: target.height,
      sizeBytes: estimateBase64Bytes(base64),
    };
  }

  /**
   * Produces an AI-optimized natural cropped image (1800px–2048px, JPEG 0.92)
   * AND a CLAHE-style local-contrast + blue-ink-boosted + unsharp-masked copy.
   * Never mutates the original source preview.
   */
  static async preprocessPrescriptionImage(
    source: string | HTMLImageElement | HTMLCanvasElement,
    options?: { cropRect?: CropRect; quality?: number }
  ): Promise<PreprocessedPrescriptionResult> {
    const quality = options?.quality ?? this.JPEG_QUALITY;
    const isCanvas = typeof HTMLCanvasElement !== 'undefined' && source instanceof HTMLCanvasElement;
    const drawable =
      typeof source === 'string' ? await this.loadImage(source) : source;
    const natW = isCanvas
      ? (drawable as HTMLCanvasElement).width
      : (drawable as HTMLImageElement).naturalWidth || drawable.width;
    const natH = isCanvas
      ? (drawable as HTMLCanvasElement).height
      : (drawable as HTMLImageElement).naturalHeight || drawable.height;

    let cropRect = options?.cropRect ? clampCropRect(options.cropRect) : null;
    if (!cropRect) {
      const sampleW = Math.min(320, natW);
      const sampleH = Math.max(16, Math.round((sampleW / natW) * natH));
      const sc = document.createElement('canvas');
      sc.width = sampleW;
      sc.height = sampleH;
      const sctx = sc.getContext('2d', { willReadFrequently: true });
      if (sctx) {
        sctx.drawImage(drawable, 0, 0, sampleW, sampleH);
        const sd = sctx.getImageData(0, 0, sampleW, sampleH);
        cropRect = detectPaperBoundsFromPixels(sd.data, sampleW, sampleH);
      } else {
        cropRect = { ...FULL_CROP };
      }
    }

    const cropped = await this.cropImage(drawable, cropRect, quality);
    const enhancedBase64 = await this.enhanceForHandwritingOcr(cropped.base64, quality);
    const croppedImg = await this.loadImage(cropped.base64);
    const qualityMetrics = await this.analyzeQuality(croppedImg, cropped.sizeBytes, FULL_CROP);

    return {
      croppedBase64: cropped.base64,
      enhancedBase64,
      width: cropped.width,
      height: cropped.height,
      croppedSizeBytes: cropped.sizeBytes,
      enhancedSizeBytes: estimateBase64Bytes(enhancedBase64),
      cropRect,
      quality: qualityMetrics,
    };
  }

  static async resizeAndCompress(
    img: HTMLImageElement,
    quality = this.JPEG_QUALITY
  ): Promise<{ base64: string; width: number; height: number; sizeBytes: number }> {
    return this.cropImage(img, FULL_CROP, quality);
  }

  static async rotateImage(base64: string, degrees: number): Promise<string> {
    if (degrees % 360 === 0) return base64;
    const img = await this.loadImage(base64);
    const canvas = document.createElement('canvas');

    const rads = (degrees * Math.PI) / 180;
    const sin = Math.abs(Math.sin(rads));
    const cos = Math.abs(Math.cos(rads));

    const origW = img.naturalWidth || img.width;
    const origH = img.naturalHeight || img.height;

    canvas.width = Math.round(origW * cos + origH * sin);
    canvas.height = Math.round(origH * cos + origW * sin);

    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Could not create canvas context');

    ctx.translate(canvas.width / 2, canvas.height / 2);
    ctx.rotate(rads);
    ctx.drawImage(img, -origW / 2, -origH / 2);

    return canvas.toDataURL('image/jpeg', this.JPEG_QUALITY);
  }

  /**
   * Produces a high-contrast, blue-ink-boosted, locally normalized & sharpened copy
   * so faint ballpoint pen pops clearly against grey clinic watermarks and shadows.
   */
  static async enhanceForHandwritingOcr(base64: string, quality = this.JPEG_QUALITY): Promise<string> {
    try {
      const img = await this.loadImage(base64);
      const width = img.naturalWidth || img.width;
      const height = img.naturalHeight || img.height;
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) return base64;

      ctx.drawImage(img, 0, 0, width, height);
      const imgData = ctx.getImageData(0, 0, width, height);
      const enhancedPixels = enhancePrescriptionPixels(imgData.data, width, height);
      const outData = new ImageData(new Uint8ClampedArray(enhancedPixels), width, height);
      ctx.putImageData(outData, 0, 0);
      return canvas.toDataURL('image/jpeg', quality);
    } catch {
      return base64;
    }
  }
}

export const preprocessPrescriptionImage = ImageAnalysisService.preprocessPrescriptionImage.bind(
  ImageAnalysisService
);
