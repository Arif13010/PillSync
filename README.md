# PillSync — Prescription Translator & Health Companion

AI-powered handwritten doctor prescription reader, multi-language Indian prescription translator, and medication reminder companion built with React, TypeScript, Express, Gemini AI, Tesseract.js, and Capacitor Android (plus a Flutter companion architecture in `flutter_project/`).

---

## 📱 Download Android APK

- **Direct Download (Latest Release — v2.0):** [Download PillSync.apk](https://github.com/Arif13010/PillSync/releases/latest/download/PillSync.apk)
- **All Releases:** [GitHub Releases](https://github.com/Arif13010/PillSync/releases)

> **Install note:** Enable *Install unknown apps* on your Android device if prompted when opening `PillSync.apk`.

---

## ✨ Key Features

- **Prescription Capture & Quality Checks:** Camera capture, image upload, HEIC & multi-page PDF stitching (`src/services/fileImport.ts`), and pre-OCR blur/lighting checks.
- **Prescription OCR & Review:** Server-side Gemini prescription parsing (`server.ts`) with lazy-loaded local Tesseract.js OCR fallback (`src/services/localPrescriptionOcr.ts`), duplicate medicine & active-ingredient safety guard (`src/utils/duplicateGuard.ts`), and medicine review workflow.
- **7 Supported Languages:** English (`en`), Hindi (`hi`), Urdu (`ur` with RTL layout), Telugu (`te`), Bengali (`bn`), Marathi (`mr`), and Tamil (`ta`) with on-demand font loading (`src/utils/fontLoader.ts`).
- **Clinical Adherence, Refill Gauges & Family Switching:** Spring-animated `AdherenceRing` and `RefillRunwayGauge` with rolling tabular numbers, family profile switcher (`ProfileSwitcherBar`), a 2-second `GlanceWidget` (with live Android home-screen `Chronometer` countdown & one-tap **Mark Taken**), bottle supply tracking, one-tap caregiver schedule sharing (`src/utils/shareSchedule.ts`), and localized adherence & refill briefs across all 7 languages (`src/utils/briefGenerator.ts`).
- **Medication Reminders, OEM Battery Exemption & Reports:** Smart dosage scheduling, rich bottle-aware dose alerts, 15-minute snooze, Android battery-optimization exemption check, 30-day doctor adherence report & CSV export (`src/utils/adherenceReport.ts`), and Capacitor Local Notifications (`com.pillsync.app`).
- **DPDP Act 2023 Privacy, Encrypted Backup & PDF Export:** Consent management, multi-profile family support, lazy-decrypted WebCrypto storage with key caching, passphrase-encrypted `.pillsync.json` backup/restore (`src/utils/backupPayload.ts`), and PDF summary export.

---

## 🛠️ Tech Stack

- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS v4, Lucide Icons, Motion
- **Backend:** Express (`server.ts`), `@google/genai`
- **Mobile (Android):** Capacitor 8 (`@capacitor/android`, `@capacitor/local-notifications`, `@capacitor/status-bar`)
- **Offline / Utilities:** `tesseract.js`, `pdfjs-dist`, `jspdf`, `heic2any`
- **Flutter Reference Architecture:** `flutter_project/`

---

## 🚀 Run Locally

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
4. Run TypeScript check and unit tests:
   ```bash
   npm run lint
   npm test
   ```

---

## 📦 Build Android APK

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

## 📄 License

Released under the [MIT License](./LICENSE).

