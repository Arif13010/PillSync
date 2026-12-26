# PillSync — Prescription Translator & Health Companion

AI-powered handwritten doctor prescription reader, multi-language Indian prescription translator, and medication reminder companion built with React, TypeScript, Express, Gemini 3 AI, and Capacitor Android (plus a Flutter companion architecture in `flutter_project/`).

---

## Download Android APK

<table>
  <tr>
    <td>
      <a href="https://github.com/Arif13010/PillSync/releases/latest/download/PillSync.apk">
        <img src="./assets/pillsync-apk-qr.png" width="160" height="160" alt="Scan to download PillSync.apk" />
      </a>
    </td>
    <td>
      <strong>Scan with your Android camera</strong> to download the latest APK directly.<br /><br />
      <ul>
        <li><strong>Direct Download (Latest Release — v2.9):</strong> <a href="https://github.com/Arif13010/PillSync/releases/latest/download/PillSync.apk">Download PillSync.apk</a></li>
        <li><strong>All Releases:</strong> <a href="https://github.com/Arif13010/PillSync/releases">GitHub Releases</a></li>
      </ul>
      <sub>Enable <em>Install unknown apps</em> on your Android device if prompted when opening <code>PillSync.apk</code>.</sub>
    </td>
  </tr>
</table>

---

## Key Features

- **Interactive Crop & Handwriting Preprocessing (`PrescriptionCropModal`, `src/utils/prescriptionImageProcessor.ts`):** Edge-to-edge mobile crop frame with 1-tap *Auto-Fit Page* and *Rotate 90°*, 1800–2048px JPEG optimization, blue-ink weighted contrast enhancement, and a real paper-only Readability Gate (Laplacian variance, fill ratio, glare %, and ink contrast) before calling Gemini.
- **Two-Pass Clinical OCR (`src/services/geminiPrompts.ts`, `src/services/geminiClient.ts`, `worker/src/index.ts`, `server.ts`):**
  - **Zero-key user experience:** Routes through a stateless, DPDP-compliant Cloudflare Worker proxy (`worker/`) with native per-IP rate limiting (`10 req/60s` OCR, `30 req/60s` translate/timing), `Cache-Control: no-store`, and `GEMINI_API_KEY` stored only as a server secret. Optional bring-your-own-key override stays tucked under *Settings → Handwriting Scan → Advanced*.
  - Accuracy-verified, hallucination-checked Gemini 3 chain with `18 s` per-pass failover: **`gemini-3-flash-preview`** (OCR primary — best cursive accuracy) → **`gemini-3.5-flash-lite`** (fast OCR fallback & translation primary) → **`gemini-3.8-flash`** (last resort) on `404`, `429`, `503`, or timeout (`temperature: 0.1`, strict `responseSchema`).
  - **Pass 1 (Verbatim Transcription & Geometry):** Extracts clinic specialty, diagnosis/complaints, deduplicated integer `followUp.days`, verbatim lines, and normalized `box_2d` coordinates.
  - **Pass 2 (Clinical Disambiguation & Indian Formulary Normalization):** Embedded Indian medical shorthand legend (`1-0-1`, `0-0-1`, `OD`, `BD`, `TDS`, `QID`, `HS`, `SOS`, `LA`, `AC`/`PC`, `x 1/52`, `5/7`, `UL`/`LL`/`B/L`), explicit **`soap`** dosage form support (22 total forms), brand-form sanity checks, and 2–3 ranked `candidates` whenever confidence `< 0.85`.
- **Deterministic Post-Processing (`src/utils/normalizeParsedPrescription.ts`):** Pure TypeScript pass run on every Gemini response before rendering `Review Scan` — backfills zeroed frequencies (`timingSource: "inferred"`) and durations, flags oral-only brand mismatches and `< 0.70` confidence lines with `needsReview` + coach notes, generates form-aware natural instructions (never `"1 tablet · Tablet"` or `"Use 1 dose."`), and deduplicates `followUpDays`.
- **Focused `Review Scan` & Line-Crop Verification (`ReviewMedicinesScreen.tsx`, `MedicineLineCropStrip.tsx`):** Compact `180px` pinned photo viewer with 1-tap *Expand*, cropped handwritten line strip above low-confidence (`< 85%`) medicine inputs, 1-tap neutral candidate pills (`#F1F4F2` → `#0F6E63`), quiet *Type manually* focus action, duplicate medicine & active-ingredient guard (`src/utils/duplicateGuard.ts`), and custom `#0F6E63` verification checkbox.
- **Two-Step Reminder Wizard & Glance Widget:** One-job-per-step `Set Automatic Reminders` wizard (Step 1: human-formatted first dose time; Step 2: missing durations only), meal-anchored human notification copy, spring-animated `DoseWidget` / `AdherenceRing` / `RefillRunwayGauge`, and Android home-screen `Chronometer` widget with one-tap **Mark Taken**.
- **7 Supported Languages:** English (`en`), Hindi (`hi`), Urdu (`ur` with RTL layout), Telugu (`te`), Bengali (`bn`), Marathi (`mr`), and Tamil (`ta`) with on-demand font loading (`src/utils/fontLoader.ts`).
- **DPDP Act 2023 Privacy, Encrypted Backup & PDF Export:** Multi-profile family support, lazy-decrypted WebCrypto storage, passphrase-encrypted `.pillsync.json` backup/restore (`src/utils/backupPayload.ts`), 30-day doctor adherence report & CSV export (`src/utils/adherenceReport.ts`), and PDF summary export.

---

## Design System

Visual governance lives in [`DESIGN.md`](./DESIGN.md):
- **Locked Genre:** Data (warm clinical `#F7F8F6` canvas, `#FFFFFF` hairline cards, `#0F6E63` Deep Apothecary Teal accent, strict semantic amber `#B45309` and red `#B91C1C` only for action/errors).
- **Typography & Icons:** `Plus Jakarta Sans` with `tabular-nums`, `Lucide` `1.75px` icons, `4/8/16/24/32` spacing, `16px` card radius, spring physics (`stiffness: 340, damping: 28, mass: 0.9`), and full `env(safe-area-inset-*)` clearance.

---

## Tech Stack

- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS v4, Lucide Icons, Motion
- **Backend:** Express (`server.ts`), `@google/genai`
- **Mobile (Android):** Capacitor 8 (`@capacitor/android`, `@capacitor/local-notifications`, `@capacitor/status-bar`)
- **Utilities:** `pdfjs-dist`, `jspdf`, `heic2any`
- **Flutter Reference Architecture:** `flutter_project/`

---

## Run Locally

**Prerequisites:** Node.js (v18+ recommended)

1. Install dependencies:
   ```bash
   npm install
   ```
2. Copy `.env.example` to `.env.local` and set your Gemini API key:
   ```env
   GEMINI_API_KEY="YOUR_GEMINI_API_KEY"
   ```
3. Start the development server:
   ```bash
   npm run dev
   ```
4. Run TypeScript check, unit tests (14 suites), and production build:
   ```bash
   npm run lint
   npm test
   npm run build
   ```

---

## Build Android APK

1. Build web assets and sync with Capacitor Android:
   ```bash
   npm run build
   npx cap sync android
   ```
2. For signed release builds, create `android/keystore.properties` (gitignored) or set `PILLSYNC_STORE_FILE`, `PILLSYNC_STORE_PASSWORD`, `PILLSYNC_KEY_ALIAS`, and `PILLSYNC_KEY_PASSWORD`:
   ```properties
   storeFile=path/to/your-release.jks
   storePassword=your-store-password
   keyAlias=your-key-alias
   keyPassword=your-key-password
   ```
3. Build the release APK:
   ```bash
   cd android
   ./gradlew assembleRelease
   ```
   Output APK: `android/app/build/outputs/apk/release/app-release.apk`

---

## License

Released under the [MIT License](./LICENSE).
