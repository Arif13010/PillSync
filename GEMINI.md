# GEMINI.md — Mandatory PillSync Workspace Rule

On every turn before creating, refactoring, or styling any widget, notification, component, or screen in PillSync:

1. **Read `DESIGN.md` First:** Always read `DESIGN.md` before creating or editing any widget, notification, or screen.
2. **Verify Every Modified Component Against `DESIGN.md`:** Before finishing, audit every modified file for:
   - Exact `DESIGN.md` color tokens (`#F7F8F6` canvas across all screens including onboarding, `#FFFFFF` + `1px solid #E4E8E5`, `#111817` / `#5A6B68` ink, `#0F6E63` / `#E7F3F1` brand accent, `#15803D` / `#B45309` / `#B91C1C` semantic states; never `#27AE60`, `#1E8449`, or `#3B82F6`; zero unmotivated gradients or decorative emojis).
   - `Plus Jakarta Sans` with `tabular-nums`, exact type scale (`44px / 28px / 17px / 15px / 11px`), `Lucide` icons only (`1.75px` stroke), `16px` / `9999px` radii, and spring physics (`stiffness: 340, damping: 28, mass: 0.9`).
   - Strictly `4px / 8px / 16px / 24px / 32px` spacing (no arbitrary margins or padding).
   - Single active navigation state with no duplicate competing highlights.
   - Safe-area insets (`env(safe-area-inset-top)` and `env(safe-area-inset-bottom)`) on all sticky headers, sheets, and footers.
   - Strictly one job and one hero element per screen paired with a plain-English coach line.
3. **Reject Anti-Patterns:**
   - Reject desktop-only UI terms (such as `"drag & drop"` or `"webcam"`) on mobile viewports.
   - Reject multi-stat card grids when one hero number belongs on screen.
   - Reject full-bleed dark teal headers that obscure status-bar icons, generic reminder nags, linear slides, and sudden pop-ins.
