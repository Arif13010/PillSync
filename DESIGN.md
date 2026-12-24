# DESIGN.md — PillSync Design System & Governance

## 1. Locked Genre & Visual Point of View

- **Locked Genre:** **Data** (strictly one genre — no Character mascots, no Atmosphere backgrounds, no Loud typography).
- **Visual Point of View:** Warm clinical precision — calm apothecary paper with one hero ring per screen and a plain-English coach line explaining what the number means.

---

## 2. Color Tokens (Strict Override — Semantic Colors Only)

Override default Tailwind and browser palettes completely. No default blue checkboxes, no secondary greens, no unmotivated gradients, and no decorative emojis.

| Token | Hex | Role |
|---|---|---|
| Background Canvas | `#F7F8F6` | Warm clinical off-white used across ALL screens including onboarding (remove all full-bleed dark teal headers so status-bar icons remain crisp) |
| Elevated Surface / Cards | `#FFFFFF` | Cards & sheets with `1px solid #E4E8E5` hairline border |
| Primary Ink | `#111817` | Primary text, hero numbers, headings |
| Muted Ink | `#5A6B68` | Secondary labels, timestamps, supporting text |
| Primary Brand Accent | `#0F6E63` | Deep Apothecary Teal — buttons, active tab, active ring, focus states |
| Primary Accent Tint | `#E7F3F1` | Selected states, subtle badges |
| Semantic Good / On Track | `#15803D` | On-track adherence, taken/good states (tint `#DCFCE7`) |
| Semantic Warning / Fair Confidence / Battery Alert | `#B45309` | Fair confidence, due soon, refill approaching, battery alert (tint `#FEF3C7`) |
| Semantic Danger / Low Confidence / Missed Dose | `#B91C1C` | Low confidence, missed dose, critical alerts, destructive errors (tint `#FEE2E2`) |

### Hard Rule
- **Never** use `#27AE60`, `#1E8449`, or browser-default `#3B82F6` anywhere in the app.
- Every non-neutral color must carry semantic meaning.
- Zero decorative emojis, zero unmotivated gradients, zero heavy drop shadows.

---

## 3. System Lock (One System Everywhere)

- **Font Family:** `Plus Jakarta Sans` (fallback `system-ui, sans-serif`) with `font-variant-numeric: tabular-nums` on every counter, time, and percentage.
- **Type Scale:**
  - **Hero Ring Number:** `44px` / weight `700` / tracking `-0.03em`
  - **Screen Title:** `28px` / weight `700` / tracking `-0.02em`
  - **Section / Card Title:** `17px` / weight `600`
  - **Body:** `15px` / weight `400` / line-height `1.45`
  - **Eyebrow / Label:** `11px` / weight `600` / tracking `0.08em` / `uppercase`
- **Icon Set:** `Lucide` exclusively, `1.75px` stroke width.
- **Spacing Scale:** Strictly `4px / 8px / 16px / 24px / 32px` (no arbitrary margins or padding).
- **Corner Radius:**
  - `16px` for all cards, modals, inputs, and standard buttons
  - `9999px` for pills, rings, and chips only
- **Safe Areas:** Respect `env(safe-area-inset-top)` and `env(safe-area-inset-bottom)` on all sticky headers, sheets, and footers so text never collides with system status or Android/iOS navigation bars.

---

## 4. Motion Physics

- Use spring physics (**`stiffness: 340`, `damping: 28`, `mass: 0.9`**) for ring fills, sheet entrances, tab indicators, and rolling number counters so elements overshoot slightly and settle naturally.
- Ban linear slides and sudden pop-ins.
- All hero numbers must roll smoothly from previous value to target value.

---

## 5. Surface Specs (Priority Order)

1. **Widget Spec (2-Second Glance):**
   - Compact lock-screen / home-screen style widget displaying **1 hero number** (remaining doses ring e.g. `2/4` or countdown `42m`) + **1 plain-English coach line** (`"After lunch · 6d left"`) + **1 action button** (`Mark Taken`).
2. **Notification Rules:**
   - Specific, meal-anchored, human copy. Never use generic nags like `"Don't forget to log today!"`.
   - *Example 1 (Dose Due):* `"Lunchtime dose: 1 tablet after eating. Tap to log and keep your rhythm steady."`
   - *Example 2 (Refill Alert):* `"4 days left on your morning strip. Refill by Thursday so the weekend doesn't slip."`
3. **Signature Moment (The Coach + Handwriting Verifier):**
   - Every Data ring (`Today`, `Refill Runway`, `Scan Clarity`) is paired directly beneath with a 1-sentence plain-English Medication Coach verdict.
   - On OCR review, pin the zoomable original prescription image on top with a single-focus confidence verification card below so users verify low-confidence medicines without truncation or clutter.

---

## 6. Designed Edge-State Copy (Opal-Style — Warm, Human, Zero System Jargon)

- **Empty State (`Today` / `Refill`):**
  `"Your shelf is clear. Point your camera at a prescription and we'll map out every dose and refill date."`
- **Error / Block State (Battery Saver / Alerts Paused):**
  `"Your phone's battery saver will silence tonight's 9:00 PM alert. You set persistent alarms so doses don't slip — tap to keep them loud."`
- **Low-Confidence OCR State:**
  `"Handwriting got tricky here (35% sure). Zoom in on the label above and type the exact name before saving."`
- **Win State (All Daily Doses Complete):**
  `"Every dose logged for today. Nothing left until tomorrow's breakfast at 8:00 AM."`

---

## 7. Strict Semantic Badge Rule (Zero Decorative Color)

Applies across OCR Processing, Split-Screen Verification, Automatic Reminder Setup, Saved Prescription Detail, and every other screen.

- **Neutral metadata tags** (`Tablet`, `Lotion`, `Cream`, `2 days`, `Affected area`, `6 Medicines`) MUST use `#F1F4F2` background with `#5A6B68` text — **NEVER** blue, purple, green, or yellow.
- **Semantic Amber** (`#FEF3C7` bg / `#B45309` text) is reserved **ONLY** for items requiring user action (e.g., `Needs timing`, `Fair confidence`).
- **Semantic Red** (`#FEE2E2` bg / `#B91C1C` text) is reserved **ONLY** for critical errors or low confidence (`< 60%`).
- **Hard ban** on royal blue (`#2563EB` / `#3B82F6`), purple badges (`#9333EA`), multi-colored time-of-day icons, and browser-default blue checkboxes.

---

## 8. OCR Processing & Split-Screen Viewport Budget

- **Reading Progress Screen:** Replace the horizontal bar with 1 centered spring-animated **Hero Progress Ring** (`tabular-nums` rolling `%`) in `#0F6E63`, paired with 1 plain-English live status line below (no duplicated status text, no blue spinner).
- **Review Scan Screen:** The pinned original-prescription viewer defaults to a compact `180px` height with a 1-tap `Expand` toggle (or drag handle) so the verification form below gets at least `55%` of the viewport height.
- **Form Column Rule on Mobile (`<= 400px`):** Never place prose inputs (`Dose: "Apply a thin layer"`, `Medicine Name`) inside narrow 3-column rows. Stack `Medicine Name` full-width above its confidence badge, and place `Dose` on its own full-width row (2-column max only for short numeric values like `Strength` + `Duration`).
- **Sticky Footer Rule:** Keep sticky footers compact (1 primary button + 1 concise warning line only when blocked) and **ALWAYS** add `padding-bottom: calc(16px + env(safe-area-inset-bottom))` so disclaimers never collide with Android/iOS system navigation bars.

---

## 9. One-Job Wizard Rule (`Set Automatic Reminders`)

- Split reminder setup into two focused steps so each step asks exactly **ONE** question:
  - **Step 1:** *"When will you take your first dose?"* (human-formatted times: `Tonight · 8:00 PM`, `Tomorrow · 8:00 AM`, `Pick another time` — **NEVER** raw ISO `2026-12-25` or colliding labels like `(NightToday`).
  - **Step 2 (only if any medicine lacks a duration):** *"How many days should these run?"* with full-width, non-clipping duration inputs and neutral/teal toggle chips (`Until doctor advises` — minimum `44px` tap height, single-line or clean 2-line wrap with zero vertical clipping).

---

## 10. Human Clinical Copy Rules (No Robotic Form Jargon)

- Never repeat the dosage form (`"1 tablet · Tablet"` → `"1 tablet"`; `"1 capsule · Capsule"` → `"1 capsule"`).
- Never output `"Use 1 dose."` for non-oral items like soap, lotion, or cream — map form-aware defaults (`Soap` → `"Use as directed during bath"`, `Cream/Lotion` → `"Apply a thin layer to affected area"`).
- Never contradict zeroed frequency slots (`0 / 0 / 0 / 0` must show `"Pick when to take this"` instead of `"Take 1 tablet, for 2 days."`).
- Hide `"Show original English"` whenever the currently selected display language is already `English`.
- Replace AI sparkle icons (`✨`) on `Special Instructions` with a standard monochrome `Lucide` `FileText` or `Info` icon.
- Format all dates for humans (`Mar 28, 2023`, never `2023-03-28`).
