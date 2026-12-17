# SONARA design system

The visual world: **a deep-field astronomical atlas of your own listening.** Ink-black space, stippled white galaxies faintly tinted by their cluster, engraved starlight, marbled gas giants, and an interface of thin-ruled instrument plates that stays out of the universe's way. References: `Sonara sources/` (stippled spiral, marbled planets, golden-ring black hole, smoky nebula ribbons, light-streak warp).

## Colour

Tokens are RGB channels in `src/app/globals.css` (so Tailwind opacity modifiers like `bg-surface/90` work) and named in `tailwind.config.ts`.

| Token | Value | Use |
|---|---|---|
| `background` | `rgb(5 6 10)` | The field; every view's ground |
| `surface` | `rgb(11 13 20)` | Panels, plates, inputs (near-opaque over the scene: `/[0.96]`) |
| `surface-raised` | `rgb(17 21 33)` | Inputs inside plates, toasts |
| `text-primary` | `rgb(243 244 248)` | Headings, values, primary buttons (as fill) |
| `text-secondary` | `rgb(160 166 181)` | Body copy, labels |
| `text-muted` | `rgb(128 134 152)` | Small notes and captions; ≥ 4.5:1 on the field |
| `accent-amber` | `rgb(232 188 131)` | Journeys, live/listening state, active trail |
| `accent-violet` / `accent-cyan` | `rgb(140 108 255)` / `rgb(100 223 255)` | Focus ring (cyan), selection, sparingly |
| `danger` | `rgb(229 72 77)` | Destructive confirm, recording |
| `border-subtle` / `border-strong` | white 9% / 16% | Hairline rules |

Cluster colours (`CLUSTER_PALETTE` in `clustering.ts`) are restrained accents assigned by cluster size; galaxies use them as a tint on white stipple, never as fills. Planet palettes (`PLANET_PALETTES`) are sampled from the reference plates. Synesthesia palettes: Prism (amber, warm white, teal, violet), Ember, Glacier.

Strategy: **restrained**. Colour lives in the scene; the interface is ink and hairlines with one primary action per surface (white fill, dark text).

## Type

| Role | Face | Use |
|---|---|---|
| Display | Bodoni Moda (`font-display`) | Page titles (40–52 px), panel titles (22–30 px), galaxy labels (15 px italic) |
| UI | Geist (`font-sans`) | Everything else; 12–15 px |
| Data | Geist Mono (`font-mono`, `.tabular`) | Counts, durations, BPM, coordinates only |

All self-hosted through `next/font`. No uppercase tracked micro-labels; section headings are sentence case at 12 px medium in `text-secondary`.

## Components

- **Plate** (`components/panels/Plate.tsx`): right-hand panel 360 px on desktop (`top-[4.5rem] right-4 bottom-4`), bottom sheet above the tab bar on phones; 1 px `border-subtle`, radius 16, soft offset shadow, no glow.
- **Buttons**: primary = `bg-text-primary text-background`, 36–40 px high, radius 8; quiet = hairline border, `text-secondary` → `text-primary` on hover; icon buttons 32–36 px. Press: `active:scale-[0.97–0.98]`.
- **Lists**: hairline-divided rows (`divide-y divide-border-subtle`), not cards. Stat strips: 3-cell grid with 1 px gaps.
- **Controls**: native selects and range inputs tinted with `accent-[rgb(var(--text-primary))]`; switches are pill toggles with `role="switch"`.
- **Labels in 3D**: DOM buttons, galaxy labels in display italic with a 16 px hairline tick; artist labels 12 px with a dark text-shadow for legibility.
- **Navigation**: 80 px rail with icon + 10.5 px label, active marked by a 1 px line; bottom tab bar under 768 px.

## Motion

- Ease: `--ease-out` `cubic-bezier(0.23, 1, 0.32, 1)`; panels enter 14 px up + fade in 260 ms, exit 150 ms ease-in.
- Camera flights: frame-rate-independent exponential approach (`1 − e^(−3.2·dt)`); reduced motion jumps.
- One authored moment per surface: camera flight (universe), stop-by-stop travel (journey), the warp itself (Synesthesia).
- `prefers-reduced-motion` and the in-app setting remove twinkle, flashes, camera punch and transition durations.

## Accessibility

Visible focus ring (2 px cyan, offset 2). Every 3D interaction has a DOM path: labels are buttons, search reaches every entity, list view replaces the canvas. Axe scans run in the end-to-end suite and fail on serious or critical issues.
