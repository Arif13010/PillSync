/**
 * Pure, dependency-free computer-vision utilities for PillSync prescription preprocessing.
 * Works identically in browser Canvas (ImageData.data) and Node tests (Uint8ClampedArray / Buffer).
 *
 * Capabilities:
 * 1. Automatic paper-boundary detection (strips dark table margins)
 * 2. Real paper-only readability metrics (Laplacian variance inside paper only,
 *    paper-to-frame fill ratio, glare/clipped-white %, ink-to-paper contrast ratio)
 * 3. Handwriting enhancement: blue/dark-ink weighted luminance + CLAHE-style local
 *    background normalization (removes grey clinic watermarks & shadows) + unsharp mask
 */

export interface CropRect {
  /** Normalized 0..1 coordinates relative to source image width/height */
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface PaperQualityMetrics {
  laplacianVariance: number;
  sharpnessScore: number; // 0..100 honest calibrated score (never fake 100 on flat/table images)
  averageLuminance: number; // 0..255 inside paper region
  glarePercent: number; // 0..100 % of clipped-white pixels (>= 245) inside paper
  paperFillRatio: number; // 0..1 estimated fraction of frame covered by prescription paper
  inkContrastRatio: number; // WCAG-style luminance ratio between paper bg (p90) and ink strokes (p5)
  readabilityScore: number; // 0..100 composite usability score
  isBlurry: boolean;
  isDark: boolean;
  isLowRes: boolean;
  hasExcessBackground: boolean;
  hasGlare: boolean;
  hasLowContrast: boolean;
  coachVerdict: string;
  warnings: string[];
}

export const FULL_CROP: CropRect = { x: 0, y: 0, width: 1, height: 1 };

export function clampCropRect(rect: CropRect, minSize = 0.2): CropRect {
  const w = Math.max(minSize, Math.min(1, rect.width));
  const h = Math.max(minSize, Math.min(1, rect.height));
  const x = Math.max(0, Math.min(1 - w, rect.x));
  const y = Math.max(0, Math.min(1 - h, rect.y));
  return { x, y, width: w, height: h };
}

/**
 * Computes perceived luminance weighted slightly against blue so faint blue ballpoint
 * ink drops darker relative to neutral white/grey paper and clinic watermarks.
 */
function inkAwareLuminance(r: number, g: number, b: number): number {
  const base = 0.46 * r + 0.44 * g + 0.1 * b;
  // Detect blue pen ink dominance (blue channel clearly stronger than red/green)
  const blueExcess = Math.max(0, b - Math.max(r, g) * 1.06);
  const darkPenalty = blueExcess * 1.35;
  return Math.max(0, Math.min(255, base - darkPenalty));
}

function perceptualLuminance(r: number, g: number, b: number): number {
  return 0.299 * r + 0.587 * g + 0.114 * b;
}

function pixelSaturation(r: number, g: number, b: number): number {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  return max === 0 ? 0 : (max - min) / max;
}

function computePercentileFromHist(hist: Uint32Array, total: number, pct: number): number {
  const target = total * pct;
  let acc = 0;
  for (let v = 0; v < 256; v++) {
    acc += hist[v];
    if (acc >= target) return v;
  }
  return 255;
}

/**
 * Automatically finds the bright, low-saturation prescription paper region
 * inside a raw photo that may include dark wood/table borders.
 */
export function detectPaperBoundsFromPixels(
  rgba: Uint8ClampedArray | Uint8Array,
  width: number,
  height: number
): CropRect {
  if (width < 16 || height < 16) return { ...FULL_CROP };

  // Build luminance histogram to separate background margins from paper
  const hist = new Uint32Array(256);
  const total = width * height;
  const lumArr = new Float32Array(total);
  const satArr = new Float32Array(total);

  for (let i = 0, p = 0; p < total; i += 4, p++) {
    const r = rgba[i];
    const g = rgba[i + 1];
    const b = rgba[i + 2];
    const lum = perceptualLuminance(r, g, b);
    lumArr[p] = lum;
    satArr[p] = pixelSaturation(r, g, b);
    hist[Math.min(255, Math.max(0, Math.round(lum)))]++;
  }

  // Estimate border luminance from the outer 4% ring
  const borderLum: number[] = [];
  const bw = Math.max(2, Math.floor(width * 0.04));
  const bh = Math.max(2, Math.floor(height * 0.04));
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (x < bw || x >= width - bw || y < bh || y >= height - bh) {
        borderLum.push(lumArr[y * width + x]);
      }
    }
  }
  borderLum.sort((a, b) => a - b);
  const borderMedian = borderLum[Math.floor(borderLum.length * 0.5)] ?? 128;

  // Estimate paper luminance from central 50% window
  const centerHist = new Uint32Array(256);
  let centerCount = 0;
  const cx0 = Math.floor(width * 0.25);
  const cx1 = Math.floor(width * 0.75);
  const cy0 = Math.floor(height * 0.25);
  const cy1 = Math.floor(height * 0.75);
  for (let y = cy0; y < cy1; y++) {
    for (let x = cx0; x < cx1; x++) {
      const l = Math.min(255, Math.max(0, Math.round(lumArr[y * width + x])));
      centerHist[l]++;
      centerCount++;
    }
  }
  const paperLum = computePercentileFromHist(centerHist, Math.max(1, centerCount), 0.75);

  // If border is already almost as bright as paper, assume page fills the frame
  if (paperLum - borderMedian < 28) {
    return { x: 0.02, y: 0.02, width: 0.96, height: 0.96 };
  }

  const lumThreshold = borderMedian + (paperLum - borderMedian) * 0.45;
  const isPaperPixel = (idx: number) => lumArr[idx] >= lumThreshold && satArr[idx] <= 0.42;

  // Find row/col spans where >= 30% of pixels are paper
  const rowPaper = new Float32Array(height);
  const colPaper = new Float32Array(width);
  for (let y = 0; y < height; y++) {
    let rowSum = 0;
    const rowOff = y * width;
    for (let x = 0; x < width; x++) {
      if (isPaperPixel(rowOff + x)) {
        rowSum++;
        colPaper[x]++;
      }
    }
    rowPaper[y] = rowSum / width;
  }
  for (let x = 0; x < width; x++) {
    colPaper[x] /= height;
  }

  const rowThr = 0.22;
  const colThr = 0.22;
  let yMin = 0;
  while (yMin < height - 1 && rowPaper[yMin] < rowThr) yMin++;
  let yMax = height - 1;
  while (yMax > yMin && rowPaper[yMax] < rowThr) yMax--;

  let xMin = 0;
  while (xMin < width - 1 && colPaper[xMin] < colThr) xMin++;
  let xMax = width - 1;
  while (xMax > xMin && colPaper[xMax] < colThr) xMax--;

  const rawW = (xMax - xMin + 1) / width;
  const rawH = (yMax - yMin + 1) / height;

  // Reject degenerate tiny detections
  if (rawW < 0.2 || rawH < 0.2) {
    return { x: 0.04, y: 0.04, width: 0.92, height: 0.92 };
  }

  // Add subtle 1.5% outward safety margin so edge handwriting isn't clipped
  const padX = 0.015;
  const padY = 0.015;
  return clampCropRect({
    x: xMin / width - padX,
    y: yMin / height - padY,
    width: rawW + padX * 2,
    height: rawH + padY * 2,
  });
}

function relativeLuminanceForWcag(lum255: number): number {
  const s = Math.max(0, Math.min(1, lum255 / 255));
  return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
}

/**
 * Computes real usability metrics strictly INSIDE the paper region (never dark table edges).
 * Returns an honest 0..100 readabilityScore and 1 plain-English coach verdict.
 */
export function analyzePaperRegionFromPixels(
  rgba: Uint8ClampedArray | Uint8Array,
  width: number,
  height: number,
  originalWidth: number,
  originalHeight: number,
  cropRect?: CropRect | null
): PaperQualityMetrics {
  const detectedInSample = detectPaperBoundsFromPixels(rgba, width, height);
  const paperFillFromPixels = Number((detectedInSample.width * detectedInSample.height).toFixed(3));
  const activeCrop = cropRect ? clampCropRect(cropRect) : detectedInSample;
  const isAlreadyTightlyCropped = Boolean(cropRect && cropRect.width >= 0.95 && cropRect.height >= 0.95);

  // If the caller explicitly passes a cropped image (full frame), measure paper coverage
  // inside that cropped image using pixel detection; otherwise use the ratio of the active crop
  const paperFillRatio = isAlreadyTightlyCropped
    ? paperFillFromPixels
    : Math.min(paperFillFromPixels, Number((activeCrop.width * activeCrop.height).toFixed(3)));

  // Inset by 4% inside the paper region so table border pixels never inflate Laplacian variance
  const x0 = Math.max(1, Math.floor((activeCrop.x + activeCrop.width * 0.04) * width));
  const x1 = Math.min(width - 2, Math.floor((activeCrop.x + activeCrop.width * 0.96) * width));
  const y0 = Math.max(1, Math.floor((activeCrop.y + activeCrop.height * 0.04) * height));
  const y1 = Math.min(height - 2, Math.floor((activeCrop.y + activeCrop.height * 0.96) * height));

  const roiW = Math.max(4, x1 - x0 + 1);
  const roiH = Math.max(4, y1 - y0 + 1);
  const gray = new Float32Array(width * height);
  const hist = new Uint32Array(256);

  let lumSum = 0;
  let glareCount = 0;
  let roiCount = 0;

  for (let y = y0 - 1; y <= y1 + 1; y++) {
    for (let x = x0 - 1; x <= x1 + 1; x++) {
      if (x < 0 || x >= width || y < 0 || y >= height) continue;
      const p = y * width + x;
      const idx = p * 4;
      const lum = perceptualLuminance(rgba[idx], rgba[idx + 1], rgba[idx + 2]);
      gray[p] = lum;
      if (x >= x0 && x <= x1 && y >= y0 && y <= y1) {
        lumSum += lum;
        if (lum >= 245) glareCount++;
        hist[Math.min(255, Math.max(0, Math.round(lum)))]++;
        roiCount++;
      }
    }
  }

  const safeCount = Math.max(1, roiCount);
  const averageLuminance = lumSum / safeCount;
  const glarePercent = (glareCount / safeCount) * 100;

  // Laplacian variance inside the paper ROI only
  let edgeSum = 0;
  let edgeSqSum = 0;
  let edgeCount = 0;
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const p = y * width + x;
      const lap =
        gray[p - width] +
        gray[p + width] +
        gray[p - 1] +
        gray[p + 1] -
        4 * gray[p];
      edgeSum += lap;
      edgeSqSum += lap * lap;
      edgeCount++;
    }
  }
  const safeEdges = Math.max(1, edgeCount);
  const lapMean = edgeSum / safeEdges;
  const laplacianVariance = Math.max(0, edgeSqSum / safeEdges - lapMean * lapMean);

  // Calibrated honest sharpness curve (never reports fake 100 on blurry/flat paper)
  // var 0..30 -> 0..15, var 100 -> 45, var 250 -> 68, var 500 -> 85, var 900+ -> 96
  const sharpnessScore = Math.min(
    98,
    Math.max(0, Math.round(100 * (1 - Math.exp(-laplacianVariance / 260))))
  );

  // Paper background vs ink stroke contrast inside ROI
  const pPaper = computePercentileFromHist(hist, safeCount, 0.9);
  const pInk = computePercentileFromHist(hist, safeCount, 0.03);
  const wcagPaper = relativeLuminanceForWcag(pPaper);
  const wcagInk = relativeLuminanceForWcag(pInk);
  const inkContrastRatio = Number(((wcagPaper + 0.05) / (wcagInk + 0.05)).toFixed(2));

  const minOrigDim = Math.min(originalWidth, originalHeight);
  const isBlurry = laplacianVariance < 95;
  const isDark = averageLuminance < 85;
  const isLowRes = minOrigDim < 600;
  const hasExcessBackground = paperFillRatio < 0.65;
  const hasGlare = glarePercent > 18;
  const hasLowContrast = inkContrastRatio < 2.2;

  // Component subscores (0..100)
  const contrastScore = Math.min(100, Math.max(10, Math.round(((inkContrastRatio - 1) / 4.5) * 100)));
  const fillScore = Math.min(100, Math.max(15, Math.round((paperFillRatio / 0.85) * 100)));
  const lightBase =
    averageLuminance >= 120 && averageLuminance <= 230
      ? 100
      : averageLuminance < 120
      ? Math.max(15, Math.round((averageLuminance / 120) * 100))
      : Math.max(35, Math.round(100 - ((averageLuminance - 230) / 25) * 65));
  const glarePenalty = Math.max(0, Math.round((glarePercent - 5) * 2.2));
  const lightScore = Math.max(10, lightBase - glarePenalty);
  const resScore = minOrigDim >= 1000 ? 100 : minOrigDim >= 600 ? 75 : 40;

  let readabilityScore = Math.round(
    sharpnessScore * 0.36 +
      contrastScore * 0.24 +
      fillScore * 0.18 +
      lightScore * 0.12 +
      resScore * 0.1
  );

  // Honest caps: never show 90+ when major blockers exist
  if (hasExcessBackground) readabilityScore = Math.min(readabilityScore, 62);
  if (isBlurry) readabilityScore = Math.min(readabilityScore, 58);
  if (hasGlare) readabilityScore = Math.min(readabilityScore, 64);
  if (isDark) readabilityScore = Math.min(readabilityScore, 55);
  if (hasLowContrast) readabilityScore = Math.min(readabilityScore, 60);
  if (isLowRes) readabilityScore = Math.min(readabilityScore, 52);
  readabilityScore = Math.max(0, Math.min(98, readabilityScore));

  // Suppress false zero-size warning when ROI is valid
  void roiW;
  void roiH;

  const warnings: string[] = [];
  if (hasExcessBackground) {
    warnings.push('Crop tighter around the paper — too much background makes handwriting blurry.');
  }
  if (isBlurry) {
    warnings.push('Handwriting looks soft inside the page. Hold steady or move closer so milligrams stay sharp.');
  }
  if (hasGlare) {
    warnings.push('Strong glare is washing out part of the ink. Tilt the phone slightly to reduce reflection.');
  }
  if (isDark) {
    warnings.push('The page looks dim. Take the photo in brighter, even light so faint pen strokes stand out.');
  }
  if (hasLowContrast) {
    warnings.push('Ink looks faint against the paper. Move into even light or crop closer around the writing.');
  }
  if (isLowRes) {
    warnings.push('Photo resolution is low. Move closer so the prescription fills the frame.');
  }

  const coachVerdict =
    warnings.length > 0
      ? warnings[0]
      : 'Handwriting is sharp and well-lit. Ready to read your prescription.';

  return {
    laplacianVariance: Math.round(laplacianVariance),
    sharpnessScore,
    averageLuminance: Math.round(averageLuminance),
    glarePercent: Number(glarePercent.toFixed(1)),
    paperFillRatio: Number(paperFillRatio.toFixed(2)),
    inkContrastRatio,
    readabilityScore,
    isBlurry,
    isDark,
    isLowRes,
    hasExcessBackground,
    hasGlare,
    hasLowContrast,
    coachVerdict,
    warnings,
  };
}

/**
 * Enhances a cropped prescription RGBA buffer for handwriting OCR:
 * 1. Blue/dark-ink weighted luminance (makes faint blue ballpoint pen pop vs grey watermarks)
 * 2. Tiled CLAHE-style adaptive local background illumination division
 *    (evens out shadows & lifts faint clinic watermarks toward white)
 * 3. Percentile contrast stretch + mild ink gamma darkening
 * 4. Gentle 3x3 unsharp mask to sharpen cursive strokes
 */
export function enhancePrescriptionPixels(
  rgba: Uint8ClampedArray | Uint8Array,
  width: number,
  height: number
): Uint8ClampedArray {
  const total = width * height;
  const inkLum = new Float32Array(total);

  // Pass 1: Blue/dark-ink weighted luminance
  for (let i = 0, p = 0; p < total; i += 4, p++) {
    inkLum[p] = inkAwareLuminance(rgba[i], rgba[i + 1], rgba[i + 2]);
  }

  // Pass 2: Local paper background grid (8x8 tiles, 80th percentile per tile)
  const gridX = Math.max(2, Math.min(8, Math.floor(width / 48)));
  const gridY = Math.max(2, Math.min(8, Math.floor(height / 48)));
  const tileW = width / gridX;
  const tileH = height / gridY;
  const tileBg = new Float32Array(gridX * gridY);

  for (let gy = 0; gy < gridY; gy++) {
    const ty0 = Math.floor(gy * tileH);
    const ty1 = Math.min(height, Math.floor((gy + 1) * tileH));
    for (let gx = 0; gx < gridX; gx++) {
      const tx0 = Math.floor(gx * tileW);
      const tx1 = Math.min(width, Math.floor((gx + 1) * tileW));
      const hist = new Uint32Array(256);
      let count = 0;
      for (let y = ty0; y < ty1; y += 2) {
        const off = y * width;
        for (let x = tx0; x < tx1; x += 2) {
          const v = Math.min(255, Math.max(0, Math.round(inkLum[off + x])));
          hist[v]++;
          count++;
        }
      }
      // 82nd percentile represents clean local paper (ignoring dark ink strokes)
      tileBg[gy * gridX + gx] = Math.max(60, computePercentileFromHist(hist, Math.max(1, count), 0.82));
    }
  }

  // Smoothly normalize every pixel against bilinearly interpolated local paper bg
  const normalized = new Float32Array(total);
  const normHist = new Uint32Array(256);
  for (let y = 0; y < height; y++) {
    const fy = (y + 0.5) / tileH - 0.5;
    const gy0 = Math.max(0, Math.min(gridY - 1, Math.floor(fy)));
    const gy1 = Math.max(0, Math.min(gridY - 1, gy0 + 1));
    const wy = Math.max(0, Math.min(1, fy - gy0));
    const rowOff = y * width;

    for (let x = 0; x < width; x++) {
      const fx = (x + 0.5) / tileW - 0.5;
      const gx0 = Math.max(0, Math.min(gridX - 1, Math.floor(fx)));
      const gx1 = Math.max(0, Math.min(gridX - 1, gx0 + 1));
      const wx = Math.max(0, Math.min(1, fx - gx0));

      const top = tileBg[gy0 * gridX + gx0] * (1 - wx) + tileBg[gy0 * gridX + gx1] * wx;
      const bot = tileBg[gy1 * gridX + gx0] * (1 - wx) + tileBg[gy1 * gridX + gx1] * wx;
      const localBg = Math.max(50, top * (1 - wy) + bot * wy);

      // Divide pixel by local paper brightness to erase shadows & faint watermarks
      const rel = Math.max(0, Math.min(255, (inkLum[rowOff + x] / localBg) * 242));
      normalized[rowOff + x] = rel;
      normHist[Math.min(255, Math.max(0, Math.round(rel)))]++;
    }
  }

  // Pass 3: Percentile stretch (push faint grey watermarks to white, deepen pen ink)
  const lowClip = computePercentileFromHist(normHist, total, 0.015);
  const highClip = computePercentileFromHist(normHist, total, 0.9);
  const span = Math.max(35, highClip - lowClip);

  const stretched = new Float32Array(total);
  for (let p = 0; p < total; p++) {
    let t = (normalized[p] - lowClip) / span;
    t = Math.max(0, Math.min(1, t));
    // Gentle soft-shoulder curve keeps light watermarks white and darkens ink strokes
    stretched[p] = Math.pow(t, 1.32) * 255;
  }

  // Pass 4: 3x3 unsharp mask (amount = 0.6) to crisp faint cursive strokes
  const out = new Uint8ClampedArray(rgba.length);
  const amount = 0.6;
  for (let y = 0; y < height; y++) {
    const rowOff = y * width;
    for (let x = 0; x < width; x++) {
      const p = rowOff + x;
      let val = stretched[p];
      if (x > 0 && x < width - 1 && y > 0 && y < height - 1) {
        const blur =
          (stretched[p - width - 1] +
            stretched[p - width] * 2 +
            stretched[p - width + 1] +
            stretched[p - 1] * 2 +
            val * 4 +
            stretched[p + 1] * 2 +
            stretched[p + width - 1] +
            stretched[p + width] * 2 +
            stretched[p + width + 1]) /
          16;
        val = val + amount * (val - blur);
      }
      const byte = Math.max(0, Math.min(255, Math.round(val)));
      const i = p * 4;
      out[i] = byte;
      out[i + 1] = byte;
      out[i + 2] = byte;
      out[i + 3] = 255;
    }
  }

  return out;
}
