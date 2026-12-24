# GEMINI.md — Mandatory PillSync Workspace Rule

On every turn before creating, refactoring, or styling any widget, notification, component, or screen in PillSync (including OCR Processing, Split-Screen Verification, Automatic Reminder Setup, and Saved Prescription Detail flows):

1. **Read `DESIGN.md` First:** Always read `DESIGN.md` before creating or editing any widget, notification, or screen.
2. **Verify Every Modified Component Against `DESIGN.md`:** Before finishing, audit every modified file for:
   - Exact `DESIGN.md` color tokens (`#F7F8F6` canvas across all screens including onboarding, `#FFFFFF` + `1px solid #E4E8E5`, `#111817` / `#5A6B68` ink, `#0F6E63` / `#E7F3F1` brand accent, `#15803D` / `#B45309` / `#B91C1C` semantic states; never `#27AE60`, `#1E8449`, `#2563EB`, `#3B82F6`, or `#9333EA`; zero unmotivated gradients or decorative emojis).
   - **Strict Semantic Badge Rule:** Neutral metadata tags (`Tablet`, `Lotion`, `Cream`, `2 days`, `Affected area`, `6 Medicines`) MUST use `#F1F4F2` bg / `#5A6B68` text — never blue, purple, green, or yellow. Amber (`#FEF3C7` / `#B45309`) is ONLY for user-action items (`Needs timing`, `Fair confidence`); Red (`#FEE2E2` / `#B91C1C`) is ONLY for critical errors or `< 60%` confidence. Zero multi-colored time-of-day icons and zero browser-default blue checkboxes.
   - `Plus Jakarta Sans` with `tabular-nums`, exact type scale (`44px / 28px / 17px / 15px / 11px`), `Lucide` icons only (`1.75px` stroke), `16px` / `9999px` radii, and spring physics (`stiffness: 340, damping: 28, mass: 0.9`).
   - Strictly `4px / 8px / 16px / 24px / 32px` spacing (no arbitrary margins or padding).
   - Single active navigation state with no duplicate competing highlights.
   - **OCR Processing & Split-Screen Viewport Budget:**
     - Reading Progress uses 1 centered spring-animated Hero Progress Ring (`tabular-nums` rolling `%`) in `#0F6E63` + 1 plain-English live status line (no horizontal bar, no duplicated status text, no blue spinner).
     - Review Scan pins the original-prescription viewer at a compact `180px` default height with a 1-tap `Expand` toggle (or drag handle) so the verification form keeps `>= 55%` of viewport height.
     - Mobile forms (`<= 400px`) stack `Medicine Name` full-width above its confidence badge and give `Dose` its own full-width row (2-column max only for short numeric values like `Strength` + `Duration`; never 3-column prose inputs).
   - **Safe-Area & Sticky Footer Rule:** Respect `env(safe-area-inset-top)` and `env(safe-area-inset-bottom)` on all sticky headers, sheets, and footers. Keep sticky footers compact (1 primary button + 1 concise warning line only when blocked) with `padding-bottom: calc(16px + env(safe-area-inset-bottom))`.
   - **One-Job Wizard Rule (`Set Automatic Reminders`):** Step 1 asks only *"When will you take your first dose?"* (human-formatted times: `Tonight · 8:00 PM`, `Tomorrow · 8:00 AM`, `Pick another time` — never raw ISO or colliding labels like `(NightToday`). Step 2 (shown only if any medicine lacks a duration) asks only *"How many days should these run?"* with full-width, non-clipping duration inputs and neutral/teal chips (`Until doctor advises`, min `44px` tap height, zero vertical clipping).
   - **Human Clinical Copy Rules:**
     - Never repeat dosage forms (`"1 tablet · Tablet"` → `"1 tablet"`).
     - Never output `"Use 1 dose."` for non-oral items (`Soap` → `"Use as directed during bath"`, `Cream/Lotion` → `"Apply a thin layer to affected area"`).
     - Zeroed frequency slots (`0 / 0 / 0 / 0`) show `"Pick when to take this"`, never `"Take 1 tablet, for 2 days."`.
     - Hide `"Show original English"` when the active display language is already `English`.
     - Use monochrome `Lucide` `FileText` or `Info` (never `✨`) on `Special Instructions`.
     - Format all dates for humans (`Mar 28, 2023`, never `2023-03-28`).
   - Strictly one job and one hero element per screen paired with a plain-English coach line.
3. **Reject Anti-Patterns:**
   - Reject desktop-only UI terms (such as `"drag & drop"` or `"webcam"`) on mobile viewports.
   - Reject multi-stat card grids when one hero number belongs on screen.
   - Reject full-bleed dark teal headers that obscure status-bar icons, generic reminder nags, linear slides, and sudden pop-ins.
   - Reject decorative colored metadata pills, royal blue (`#2563EB` / `#3B82F6`), purple badges (`#9333EA`), multi-colored time-of-day icons, browser-default blue checkboxes, AI sparkle icons (`✨`) on clinical instructions, horizontal OCR progress bars, blue spinners, uncollapsed tall prescription viewers on Review Scan, narrow 3-column mobile prose inputs, sticky footers missing `env(safe-area-inset-bottom)`, multi-question reminder setup screens, raw ISO dates, colliding time labels (`(NightToday`), duplicated dosage forms, robotic `"Use 1 dose."` copy, contradictory zero-slot instructions, and redundant `"Show original English"` toggles.
