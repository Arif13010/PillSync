# Design System: PillSync (Swadeshi Strip-Pack & Foil)

<!-- impeccable:design-schema 1 -->

## Visual World

**Swadeshi Strip-Pack & Foil** — Daylight-first clinical clarity inspired by Indian pharmacy dispensing envelopes and medicine blister packs. Designed for patients and family caregivers in India managing prescriptions and daily doses across 7 languages (including Urdu RTL).

## Color Tokens

| Token | Value | Role |
|---|---|---|
| `--ps-ground` | `#F7F6F2` | Porcelain paper canvas |
| `--ps-surface` | `#FFFFFF` | Elevated sheet surface |
| `--ps-surface-muted` | `#EFECE4` | Subtle divider/footer surface |
| `--ps-border` | `#DFDDD4` | 1px hairline border |
| `--ps-border-strong` | `#C9C5B9` | Hover/interactive border |
| `--ps-teal` | `#0F4C5C` | Committed header, primary navigation & scan CTA |
| `--ps-teal-hover` | `#0A3743` | Pressed/hover teal |
| `--ps-teal-soft` | `#E6F2F3` | Active selection & translated instruction tint |
| `--ps-ink` | `#142429` | Primary body & heading ink |
| `--ps-ink-muted` | `#4B5D63` | Secondary labels & metadata |
| `--ps-emerald` | `#15803D` | Taken / verified / DPDP consent |
| `--ps-emerald-soft` | `#ECFDF5` | Taken pill & consent background |
| `--ps-amber` | `#B45309` | Due dose / quality warning / offline queue |
| `--ps-amber-soft` | `#FEF3C7` | Due & warning badge fill |
| `--ps-crimson` | `#BE123C` | Destructive actions & error alerts |
| `--ps-crimson-soft` | `#FFF1F2` | Error banner & isolated delete hover |

## Typography

- **Primary UI & Display:** Self-hosted `Public Sans` variable font (`100–900`) in `assets/fonts/public-sans-latin*.woff2`.
- **Multilingual Indian Scripts:** Bundled `@fontsource/noto-sans-devanagari`, `@fontsource/noto-sans-bengali`, `@fontsource/noto-sans-tamil`, `@fontsource/noto-sans-telugu`, and `@fontsource/noto-nastaliq-urdu` (with full `dir="rtl"` support).
- **Numerals:** `tabular-nums` on all dose times, counts, and PIN inputs.

## Layout & Component Grammar

- **Mobile-First Shell:** `sm:max-w-md` (`448px`) centered frame on desktop over `#ECEAE2` mat, full `100dvh` on mobile PWA and Capacitor Android.
- **Sheets over Cards:** `1px solid #DFDDD4` hairline-bordered sheets (`rounded-2xl`) with `divide-y divide-[#EFECE4]` row lists rather than nested drop-shadow cards.
- **Safety Isolation:** Destructive actions (delete prescription, delete account, sign out) are separated by hairline dividers or generous spacing and use outline-until-hovered `#BE123C` styling.
