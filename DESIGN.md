# DESIGN.md — PillSync Design System & Governance

<!-- impeccable:design-schema 1 -->

## 1. Locked Genre & Visual Point of View

- **Locked Genre:** **Data** (strictly one genre; never mix with Character, Atmosphere, Quiet, or Loud).
- **Visual Point of View:** PillSync turns prescription adherence and pill supply into calm, clinical-grade gauges paired with plain-English guidance that tells the patient what the numbers mean at a glance.

---

## 2. Color Tokens (1 Background, 1 Accent, Strict Semantic Colors Only)

| Token | Hex | Role |
|---|---|---|
| Background Canvas | `#F6F7F5` | Primary app canvas |
| Surface (Cards / Sheets) | `#FFFFFF` | Cards & sheets with `1px solid #E3E7E4` hairline border (no heavy drop shadows) |
| Primary Ink | `#111613` | Primary text, hero metrics, headings |
| Muted Ink | `#5F6B64` | Secondary labels, timestamps, supporting text |
| Primary Action Accent | `#0F766E` | Primary buttons, active OCR scan reticle, focus states only |
| Semantic — On Track / Taken | `#16A34A` | On-track adherence, logged/taken state (soft tint `#E9F7EE`) |
| Semantic — Due Soon / Refill Approaching | `#D97706` | Due soon, snoozed, refill approaching (soft tint `#FEF5E6`) |
| Semantic — Missed / Overdue / Critical Low Stock | `#DC2626` | Missed, overdue, critical low stock, destructive errors (soft tint `#FDECEC`) |

### Hard Bans
- **Zero decorative emojis** anywhere in the UI.
- **Zero unmotivated gradients** (no indigo/purple AI gradients or decorative gradient fills).
- **Zero decorative color** — every colored element must encode adherence status, refill urgency, or the single primary action (`#0F766E`).

---

## 3. Single System Lock (Zero Exceptions)

- **Font Family:** `Inter` (or `Plus Jakarta Sans` if already installed) across the entire app, with mandatory tabular numerals (`tabular-nums` / `FontFeature.tabularFigures()`) on every counter, timer, dosage, and percentage.
- **Type Scale:**
  - **Hero Metric:** `48px` / weight `700` / tracking `-0.03em`
  - **Screen Title:** `24px` / weight `700` / tracking `-0.02em`
  - **Section Header:** `17px` / weight `600`
  - **Body & Plain-English Brief:** `15px` / weight `400` / line-height `1.45`
  - **Metric Label:** `12px` / weight `600` / tracking `+0.04em` / `uppercase`
- **Icon Set:** `Lucide` icons only, `1.75px` stroke width, uniform sizing (`20px` inline, `24px` navigation).
- **Spacing Scale:** Strictly `4 / 8 / 16 / 24 / 32` px everywhere.
- **Corner Radius:**
  - `16px` for cards and containers
  - `12px` for buttons and inputs
  - `999px` for status pills and progress rings

---

## 4. Motion Physics

- All transitions, progress rings, and rolling numbers must settle with spring physics: **`stiffness: 280`, `damping: 24`, `mass: 1`** (slight overshoot and settle).
- Numbers must **roll smoothly** when doses are logged or inventory decrements.
- **Hard ban** on linear slides, instant snaps, and elements popping in from nowhere.

---

## 5. Surface Specs (Strict Build Priority Order)

1. **The Widget (2-Second Glance):**
   - Displays exactly **1 hero number** (next dose countdown e.g. `14m` or today's adherence ring `3/4`) and **1 primary action** (`Mark Taken` button) that logs the dose and decrements pill inventory without opening the full app.
2. **The Persistent Notification (Core Screen):**
   - Specific, well-timed, human copy for battery-bypass persistent dose reminders and refill alerts. Ban generic reminders like *"Don't forget to take your meds!"*.
   - *Persistent Dose Alert:* `"8:00 AM Metformin (500 mg) is waiting. Take with breakfast — 14 pills left in this bottle."` `[Mark Taken]` `[Snooze 15m]`
   - *Predictive Refill Alert:* `"At 2 pills a day, Lisinopril hits zero Thursday morning (6 left). Queue your refill by Tuesday."`
3. **The App & Signature Moment (Delete Test):**
   - Every main screen pairs its **1 huge hero ring/gauge** (never tables or 3 equal stat cards) with a **Plain-English Adherence & Refill Brief** directly underneath that interprets the number in one human sentence (e.g., *"You've logged 94% on time this week, but your 9 PM dose slipped twice — shifting it 30 minutes later matches when you actually take it."*).
   - On-device OCR scanning animates extracted dosage lines directly into a verified schedule ring.

---

## 6. Designed Edge States (Exact Human Copy)

- **Empty State (No Prescriptions Yet):**
  - `"No bottles on your shelf yet. Point your camera at a prescription label and we'll pull the schedule and count for you."` + single `#0F766E` `Scan Prescription` button.
- **Error / Block State (Battery Optimization Blocking Persistent Alerts):**
  - `"Your phone's battery saver will silence tonight's 9:00 PM reminder. You set persistent alerts so doses don't slip — allow background priority to keep them on."`
- **Error State (Blurry OCR Scan):**
  - `"The dosage line was too blurry to trust. Hold the bottle steady under light — we won't guess on milligrams."`
- **Win State (100% Daily Adherence):**
  - `"4 of 4 taken today. Every bottle count is synced — nothing left until 8:00 AM tomorrow."` *(Paired with the adherence ring completing with a spring settle and rolling counter tick.)*
