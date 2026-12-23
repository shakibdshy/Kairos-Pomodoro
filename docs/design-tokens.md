# Design tokens

Kairos uses a three-layer token system so color, typography, spacing, radius,
and elevation stay consistent across every theme and platform.

## Layer 1 — primitives

Per-theme raw values live in the `:root`, `.dark`, and `[data-theme="..."]`
blocks of `src/styles.css` as `--c-*` variables (for example `--c-primary`,
`--c-bg`, `--c-text-muted`, `--c-shadow`). Theme variants: Sahara (default),
Forest, Ocean, Mono, each in light and dark.

Wallpaper-derived Material You palettes on Android 12+ are mapped into the same
variables at runtime by `src/lib/dynamic-color.ts` after contrast-checking every
foreground/background pair.

Spacing and radius primitives use a 4/8px grid: `--space-1` (4px), `--space-2`
(8px), `--space-3` (12px), `--space-4` (16px), `--space-5` (20px), `--space-6`
(24px), `--space-8` (32px), `--space-10` (40px), `--space-12` (48px),
`--space-16` (64px), plus `--radius-sm/md/lg/xl`.

## Layer 2 — semantic

Tailwind utilities map the primitives in `@theme`:

- **Color:** `bg-sahara-bg`, `bg-sahara-surface`, `bg-sahara-card`,
  `text-sahara-text`, `text-sahara-text-secondary`, `text-sahara-text-muted`,
  `text-sahara-primary`, `text-sahara-on-primary`, and the accessible intent
  tokens `sahara-success`, `sahara-warning`, `sahara-danger` with their
  `on-*` foreground pairs. Use semantic tokens instead of raw hex or Tailwind
  palette colors.
- **Type:** `text-xs` = 11px labels/captions, `text-sm` / `text-base` = 16px
  body, `text-lg` / `text-xl` / `text-2xl` = 24px titles, `text-3xl` /
  `text-4xl` / `text-5xl` / `text-6xl` = 32px display headings. The timer
  readout uses the dedicated `.kairos-timer-value` clamp. Two weights only:
  500 and 700. Each screen must stay within four sizes and two weights.
- **Spacing:** Tailwind's 4px-based scale; use integer steps only (4/8/12/16/
  24/32/48...). No fractional utilities such as `gap-1.5` or `p-3.5`.
- **Elevation:** `shadow-*` utilities resolve to theme-tinted `color-mix`
  shadows driven by `--c-shadow`; never use pure black or neutral-gray shadows.
- **Glass/blur:** `backdrop-blur` is limited to layering surfaces — bottom
  navigation, the floating mini player, modal scrims, and toasts. Content cards
  stay opaque.

## Layer 3 — components

Component classes near the end of `src/styles.css` (`.kairos-mobile-nav-*`,
`.kairos-mini-player`, `.kairos-safe-frame`, `.kairos-modal-panel`,
`.kairos-toast`, `.kairos-timer-page`, `.kairos-skip-link`, `.kairos-glow`)
encode reusable component decisions on top of the semantic tokens.

## Enforcement

`src/test/design-system.test.ts` verifies WCAG AA contrast for every theme token
pair, the typography/weight budget, the 4/8px spacing grid, semantic-only
colors, tinted shadows, and the blur allowlist. Keep new UI on tokens so the
suite stays green.
