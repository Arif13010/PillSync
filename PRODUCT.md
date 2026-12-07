# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Patients and family caregivers in India managing handwritten doctor prescriptions and daily medication schedules across multiple languages and family profiles, including older adults who need high legibility and effortless daily guidance.

## Product Purpose

PillSync turns hard-to-read handwritten prescriptions into clear, translated medication instructions and reliable daily reminders. Success means a first-time user can go from scanning a prescription to active, understandable reminders with zero confusion, while older adults and caregivers can read and act on daily doses effortlessly in a Play Store-ready mobile health companion.

## Positioning

Offline-capable, privacy-first (DPDP Act 2023) Indian prescription translator and family medication companion supporting 7 Indian languages—English, Hindi, Urdu (with full RTL layout), Telugu, Bengali, Marathi, and Tamil—with local Tesseract.js OCR fallback and on-device encrypted storage.

## Operating Context

- Mobile-first app shell (`sm:max-w-md` phone frame on desktop, full viewport on mobile PWA and Capacitor Android APK `com.pillsync.app`).
- Used at home, clinics, and pharmacies—often under varied lighting or by caregivers helping elderly parents.
- Core workflows: onboarding/language selection, local account & app lock, prescription capture (camera, gallery, HEIC, PDF) with pre-OCR quality check, AI + offline OCR parsing, medicine review & verification, translated prescription view, smart meal-time & custom reminders with dose logging, family profile switching, and DPDP compliance & PDF export.

## Capabilities and Constraints

- React 19, TypeScript, Vite, Tailwind CSS v4, Lucide icons, Motion, Capacitor 8 Android, Express backend (`server.ts`).
- Must preserve all 7 languages (`en`, `hi`, `ur` RTL, `te`, `bn`, `mr`, `ta`) and font stacks (`@fontsource/noto-*`).
- Must preserve offline-first OCR/assistant, DPDP Act 2023 privacy controls, multi-profile family support, PDF export, and Capacitor native notification/status-bar integrations.
- Must preserve all existing tests (`npm test`) and TypeScript checks (`npm run lint`).

## Brand Commitments

- Name: **PillSync** ("Prescription Translator & Health Companion").
- Play Store / public launch quality bar: trustworthy, calm, accessible consumer health companion.

## Evidence on Hand

- Existing working application in `src/components/`, `src/services/`, `src/translations/`, `src/config/`, and `server.ts`.
- Unit test suite in `src/services/__tests__/`, `src/translations/__tests__/`, `src/utils/__tests__/`.

## Product Principles

1. **Zero-confusion scan-to-reminder flow:** Every step from capture to quality check, review, translation, and reminder creation feels obvious and guided.
2. **Effortless legibility for all ages:** High contrast, generous tap targets, clear visual hierarchy, and unambiguous dose timing.
3. **True multilingual & RTL parity:** All 7 Indian languages, including Urdu RTL, feel native rather than retrofitted.
4. **Trust through transparency:** Offline/online status, AI vs. local OCR, and DPDP privacy controls are clear without alarming the user.
5. **Mobile-native polish:** Built for thumb reach, safe-area insets, and Capacitor Android + PWA responsiveness.

## Accessibility & Inclusion

- High-contrast text (WCAG AA minimum, aiming higher for primary medication instructions) and large, forgiving touch targets for older adults.
- Full RTL layout support for Urdu (`ur`) and proper script rendering for Devanagari, Telugu, Bengali, and Tamil.
- Respects `prefers-reduced-motion`.
