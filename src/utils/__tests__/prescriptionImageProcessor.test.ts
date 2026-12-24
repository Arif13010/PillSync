import assert from 'node:assert/strict';
import {
  FULL_CROP,
  analyzePaperRegionFromPixels,
  detectPaperBoundsFromPixels,
  enhancePrescriptionPixels,
} from '../prescriptionImageProcessor';

console.log('Running PillSync prescriptionImageProcessor Tests...');

function createSyntheticPrescription(opts: {
  width: number;
  height: number;
  marginX: number;
  marginY: number;
  tableNoise?: boolean;
  blurInk?: boolean;
  glarePatch?: boolean;
  faintBlueInk?: boolean;
  watermark?: boolean;
  shadow?: boolean;
}): Uint8ClampedArray {
  const {
    width,
    height,
    marginX,
    marginY,
    tableNoise = true,
    blurInk = false,
    glarePatch = false,
    faintBlueInk = true,
    watermark = true,
    shadow = true,
  } = opts;
  const rgba = new Uint8ClampedArray(width * height * 4);

  const px0 = Math.round(width * marginX);
  const px1 = Math.round(width * (1 - marginX));
  const py0 = Math.round(height * marginY);
  const py1 = Math.round(height * (1 - marginY));

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      const inPaper = x >= px0 && x < px1 && y >= py0 && y < py1;

      if (!inPaper) {
        // Dark textured table border (would falsely inflate global Laplacian variance!)
        const grain = tableNoise ? (((x * 13 + y * 29) % 55) - 27) : 0;
        rgba[i] = Math.max(0, Math.min(255, 42 + grain));
        rgba[i + 1] = Math.max(0, Math.min(255, 32 + grain));
        rgba[i + 2] = Math.max(0, Math.min(255, 24 + grain));
        rgba[i + 3] = 255;
        continue;
      }

      // Base warm white paper with optional left-to-right shadow gradient
      const nx = (x - px0) / Math.max(1, px1 - px0);
      const ny = (y - py0) / Math.max(1, py1 - py0);
      const shade = shadow ? Math.round((1 - nx) * 28) : 0;
      let r = 240 - shade;
      let g = 238 - shade;
      let b = 233 - shade;

      // Faint grey clinic watermark bands behind handwriting
      if (watermark) {
        const diag = Math.abs(((x + y) % 34) - 17);
        if (diag < 6) {
          r -= 24;
          g -= 24;
          b -= 22;
        }
      }

      // Clipped-white glare test patch
      if (glarePatch && nx > 0.2 && nx < 0.8 && ny > 0.2 && ny < 0.8) {
        r = 253;
        g = 253;
        b = 253;
      }

      // Horizontal + wave strokes simulating faint blue ballpoint pen handwriting lines
      const lineSpacing = Math.max(12, Math.round((py1 - py0) / 8));
      const ly = (y - py0) % lineSpacing;
      const inTextBand = ny > 0.14 && ny < 0.86 && nx > 0.08 && nx < 0.9;
      const waveY = Math.sin(x * 0.45) * 1.8;
      const isStroke = inTextBand && (Math.abs(ly - 6 - waveY) <= (blurInk ? 3.2 : 1.1));
      if (isStroke) {
        if (faintBlueInk) {
          // Faint blue pen (higher B than R/G, subtle contrast against paper)
          if (blurInk) {
            r = Math.max(0, r - 22);
            g = Math.max(0, g - 20);
            b = Math.max(0, b - 4);
          } else {
            r = Math.max(0, r - 75);
            g = Math.max(0, g - 68);
            b = Math.max(0, b - 10);
          }
        } else {
          r = 25;
          g = 25;
          b = 30;
        }
      }

      rgba[i] = Math.max(0, Math.min(255, r));
      rgba[i + 1] = Math.max(0, Math.min(255, g));
      rgba[i + 2] = Math.max(0, Math.min(255, b));
      rgba[i + 3] = 255;
    }
  }

  if (blurInk) {
    // Apply 3 passes of 3x3 box blur strictly inside paper so ink genuinely mimics out-of-focus lens
    // while keeping the dark table border razor-sharp!
    const tmp = new Uint8ClampedArray(rgba);
    for (let pass = 0; pass < 3; pass++) {
      for (let y = py0 + 1; y < py1 - 1; y++) {
        for (let x = px0 + 1; x < px1 - 1; x++) {
          for (let c = 0; c < 3; c++) {
            let sum = 0;
            for (let dy = -1; dy <= 1; dy++) {
              for (let dx = -1; dx <= 1; dx++) {
                sum += tmp[((y + dy) * width + (x + dx)) * 4 + c];
              }
            }
            rgba[(y * width + x) * 4 + c] = Math.round(sum / 9);
          }
        }
      }
      tmp.set(rgba);
    }
  }

  return rgba;
}

function cropRgba(
  src: Uint8ClampedArray,
  w: number,
  h: number,
  rect: { x: number; y: number; width: number; height: number }
): { rgba: Uint8ClampedArray; width: number; height: number } {
  const sx = Math.round(rect.x * w);
  const sy = Math.round(rect.y * h);
  const sw = Math.max(16, Math.round(rect.width * w));
  const sh = Math.max(16, Math.round(rect.height * h));
  const out = new Uint8ClampedArray(sw * sh * 4);
  for (let y = 0; y < sh; y++) {
    for (let x = 0; x < sw; x++) {
      const si = ((sy + y) * w + (sx + x)) * 4;
      const di = (y * sw + x) * 4;
      out[di] = src[si];
      out[di + 1] = src[si + 1];
      out[di + 2] = src[si + 2];
      out[di + 3] = 255;
    }
  }
  return { rgba: out, width: sw, height: sh };
}

function meanBrightnessAt(
  rgba: Uint8ClampedArray,
  w: number,
  pred: (x: number, y: number) => boolean
): number {
  let sum = 0;
  let count = 0;
  for (let y = 0; y < rgba.length / (w * 4); y++) {
    for (let x = 0; x < w; x++) {
      if (!pred(x, y)) continue;
      const i = (y * w + x) * 4;
      sum += 0.299 * rgba[i] + 0.587 * rgba[i + 1] + 0.114 * rgba[i + 2];
      count++;
    }
  }
  return count > 0 ? sum / count : 0;
}

// 1. Auto-crop removes wide dark table margins (paper occupies ~38% of frame -> >= 92% after crop)
{
  const W = 400;
  const H = 300;
  const raw = createSyntheticPrescription({
    width: W,
    height: H,
    marginX: 0.2, // 60% width paper
    marginY: 0.18, // 64% height paper (~38% area)
  });

  const detected = detectPaperBoundsFromPixels(raw, W, H);
  const rawFill = detected.width * detected.height;
  assert.ok(rawFill < 0.55, `Expected detected paper area < 55% in wide-margin shot, got ${(rawFill * 100).toFixed(1)}%`);

  const rawQuality = analyzePaperRegionFromPixels(raw, W, H, 1200, 900);
  assert.equal(rawQuality.hasExcessBackground, true, 'Must flag excess dark table background');
  assert.match(rawQuality.coachVerdict, /Crop tighter/i);
  assert.ok(rawQuality.readabilityScore <= 62, `Uncropped score must be capped honestly, got ${rawQuality.readabilityScore}`);

  // Crop using detected bounds
  const cropped = cropRgba(raw, W, H, detected);
  const croppedQuality = analyzePaperRegionFromPixels(
    cropped.rgba,
    cropped.width,
    cropped.height,
    1800,
    1350,
    FULL_CROP
  );
  assert.ok(croppedQuality.paperFillRatio >= 0.9, `Expected cropped fill >= 90%, got ${(croppedQuality.paperFillRatio * 100).toFixed(1)}%`);
  assert.ok(
    croppedQuality.readabilityScore > rawQuality.readabilityScore,
    `Expected cropped readability (${croppedQuality.readabilityScore}) > raw (${rawQuality.readabilityScore})`
  );
}

// 2. Sharp noisy table edges must NOT produce a fake 100/100 score on a blurry/faint page
{
  const W = 320;
  const H = 240;
  const blurryWithSharpTable = createSyntheticPrescription({
    width: W,
    height: H,
    marginX: 0.2,
    marginY: 0.2,
    tableNoise: true,
    blurInk: true,
    watermark: false,
  });
  const q = analyzePaperRegionFromPixels(blurryWithSharpTable, W, H, 1200, 900);
  assert.equal(q.isBlurry, true, 'Must detect blur inside paper ROI despite noisy table border');
  assert.ok(q.readabilityScore < 65, `Must never report fake 100/100 on blurry paper, got ${q.readabilityScore}`);
}

// 3. Glare detection catches clipped-white washout
{
  const W = 280;
  const H = 280;
  const glared = createSyntheticPrescription({
    width: W,
    height: H,
    marginX: 0.02,
    marginY: 0.02,
    glarePatch: true,
    shadow: false,
    watermark: false,
  });
  const q = analyzePaperRegionFromPixels(glared, W, H, 1400, 1400, FULL_CROP);
  assert.equal(q.hasGlare, true, 'Must flag glare when >= 18% of paper is clipped white');
  assert.ok(q.glarePercent > 20, `Expected glarePercent > 20, got ${q.glarePercent}`);
}

// 4. Blue/dark-ink boost + local contrast normalization dramatically improves blue pen vs watermark gap
{
  const W = 240;
  const H = 240;
  const raw = createSyntheticPrescription({
    width: W,
    height: H,
    marginX: 0.0,
    marginY: 0.0,
    faintBlueInk: true,
    watermark: true,
    shadow: true,
  });
  const enhanced = enhancePrescriptionPixels(raw, W, H);

  const isInk = (x: number, y: number) => {
    const lineSpacing = Math.max(12, Math.round(H / 8));
    const ly = y % lineSpacing;
    const ny = y / H;
    const nx = x / W;
    const waveY = Math.sin(x * 0.45) * 1.8;
    return ny > 0.14 && ny < 0.86 && nx > 0.08 && nx < 0.9 && Math.abs(ly - 6 - waveY) <= 0.8;
  };
  const isBg = (x: number, y: number) => {
    const lineSpacing = Math.max(12, Math.round(H / 8));
    const ly = y % lineSpacing;
    const ny = y / H;
    const nx = x / W;
    return ny > 0.14 && ny < 0.86 && nx > 0.08 && nx < 0.9 && ly >= 14 && ly <= 20;
  };

  const rawGap = meanBrightnessAt(raw, W, isBg) - meanBrightnessAt(raw, W, isInk);
  const enhGap = meanBrightnessAt(enhanced, W, isBg) - meanBrightnessAt(enhanced, W, isInk);
  assert.ok(
    enhGap > rawGap * 1.8,
    `Expected ink-to-paper separation to boost >1.8x (raw=${rawGap.toFixed(1)}, enhanced=${enhGap.toFixed(1)})`
  );
  console.log(`  Ink/Paper contrast separation boosted: ${rawGap.toFixed(1)} -> ${enhGap.toFixed(1)} (+${Math.round(((enhGap - rawGap) / rawGap) * 100)}%)`);
}

console.log('✓ All prescriptionImageProcessor tests passed!');
