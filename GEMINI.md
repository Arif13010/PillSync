# GEMINI.md — Mandatory PillSync UI/UX Governance Rule

1. **Read `DESIGN.md` First:** On every turn before creating, refactoring, or styling any widget, notification, component, or screen in PillSync, you MUST read `DESIGN.md` first.
2. **Enforce Single-Genre Data Discipline:**
   - Strictly **one job and one hero element** per screen (1 hero ring/gauge paired with a Plain-English Adherence & Refill Brief; never tables or 3 equal stat cards).
   - Strictly **`4 / 8 / 16 / 24 / 32` px** spacing everywhere.
   - **Semantic-only colors** (`#F6F7F5` canvas, `#FFFFFF` + `1px #E3E7E4` border, `#111613` / `#5F6B64` ink, `#0F766E` primary action, `#16A34A` / `#D97706` / `#DC2626` semantic states). Zero decorative emojis, zero unmotivated gradients, zero decorative color.
   - **Single System Lock:** `Inter` (or `Plus Jakarta Sans` if installed), `tabular-nums` / `FontFeature.tabularFigures()` on all numbers/timers/dosages/percentages, `Lucide` icons only (`1.75px` stroke, `20px` inline / `24px` nav), and `16px` / `12px` / `999px` radii.
   - **Spring Physics & Rolling Numbers:** `stiffness: 280`, `damping: 24`, `mass: 1` for all transitions, progress rings, and rolling counters. Zero linear slides or instant snaps.
   - **Human Copy:** Plain-English briefs, specific persistent notification copy, and the exact designed edge-state copy from `DESIGN.md`.
3. **Post-Edit Audit:** After every UI change, audit your diff against `DESIGN.md` and immediately fix any violation before reporting completion.
