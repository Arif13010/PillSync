import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const iconsDir = path.join(__dirname, '../public/icons');

function crc32(buf) {
  let table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c;
  }
  let crc = -1;
  for (let i = 0; i < buf.length; i++) {
    crc = (crc >>> 8) ^ table[(crc ^ buf[i]) & 0xff];
  }
  return (crc ^ (-1)) >>> 0;
}

function makeChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeAndData = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(typeAndData), 0);
  return Buffer.concat([len, typeAndData, crc]);
}

function clamp01(v) {
  return Math.max(0, Math.min(1, v));
}

function generatePillSyncPng(size, isMaskable = false) {
  const width = size;
  const height = size;
  const rawData = Buffer.alloc((width * 4 + 1) * height);
  let offset = 0;

  const scale = isMaskable ? 0.34 : 0.40;

  for (let y = 0; y < height; y++) {
    rawData[offset++] = 0;
    const ty = y / height;

    for (let x = 0; x < width; x++) {
      const tx = x / width;
      const t = clamp01(0.55 * ty + 0.45 * tx);
      // Smooth gradient: #1565C0 -> #1E88E5 -> #2E9E6B
      const r = Math.round(24 + t * (46 - 24));
      const g = Math.round(126 + t * (168 - 126));
      const b = Math.round(224 + t * (116 - 224));

      const cx = width / 2;
      const cy = height / 2;
      const dx = (x - cx) / (width * scale);
      const dy = (y - cy) / (height * scale);

      // Rotate -45 deg for classic pill capsule
      const rotX = (dx + dy) * 0.70710678;
      const rotY = (-dx + dy) * 0.70710678;

      // Signed distance to a rounded capsule of half-length 0.42 and radius 0.30
      const halfLen = 0.36;
      const radius = 0.28;
      const clampedX = Math.max(-halfLen, Math.min(halfLen, rotX));
      const distCapsule = Math.hypot(rotX - clampedX, rotY) - radius;

      // Soft circle aura behind pill
      const auraDist = Math.hypot(dx, dy);
      const inAura = auraDist < 0.92;

      // Anti-aliased pill coverage
      const pillAlpha = clamp01(0.5 - distCapsule * width * 0.18);
      const isRightHalf = rotX > 0.025;
      const isDivider = Math.abs(rotX) <= 0.032;

      if (pillAlpha > 0.02 && !isDivider) {
        // Left half bright white, right half soft mint-white
        const pr = isRightHalf ? 222 : 255;
        const pg = isRightHalf ? 250 : 255;
        const pb = isRightHalf ? 238 : 255;
        rawData[offset++] = Math.round(r * (1 - pillAlpha) + pr * pillAlpha);
        rawData[offset++] = Math.round(g * (1 - pillAlpha) + pg * pillAlpha);
        rawData[offset++] = Math.round(b * (1 - pillAlpha) + pb * pillAlpha);
        rawData[offset++] = 255;
      } else {
        const bgBoost = inAura ? 10 : 0;
        rawData[offset++] = Math.min(255, r + bgBoost);
        rawData[offset++] = Math.min(255, g + bgBoost);
        rawData[offset++] = Math.min(255, b + bgBoost);
        rawData[offset++] = 255;
      }
    }
  }

  const compressed = zlib.deflateSync(rawData);
  const header = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  return Buffer.concat([header, makeChunk('IHDR', ihdr), makeChunk('IDAT', compressed), makeChunk('IEND', Buffer.alloc(0))]);
}

fs.writeFileSync(path.join(iconsDir, 'icon-192.png'), generatePillSyncPng(192));
fs.writeFileSync(path.join(iconsDir, 'icon-512.png'), generatePillSyncPng(512));
fs.writeFileSync(path.join(iconsDir, 'icon-maskable.png'), generatePillSyncPng(512, true));
fs.writeFileSync(path.join(iconsDir, 'apple-touch-icon.png'), generatePillSyncPng(180));

console.log('PNG Icons 192, 512, maskable, apple-touch-icon created successfully');
