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
