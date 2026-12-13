// Design tokens: the single source for spacing, radii, type, glass and motion.
// Documented in docs/design/tokens.md. Derived from PLAN.md §1.7 until the
// human's reference images land in docs/design/references/.

export const space = { 0: 0, 1: 4, 2: 8, 3: 12, 4: 16, 5: 24, 6: 32, 7: 48 } as const;

export const radius = { tick: 1, card: 22, panel: 28, pill: 999 } as const;

export const font = {
  ui: "'Geist Variable', system-ui, sans-serif",
  mono: "'Geist Mono Variable', ui-monospace, monospace",
} as const;

/** Never more than 3 of these on one widget. */
export const type = {
  numeral: { size: 56, weight: 200, tracking: -0.03 },
  title: { size: 15, weight: 450, tracking: -0.005 },
  caption: { size: 11, weight: 450, tracking: 0.02 },
} as const;

export const ink = {
  light: { strong: 'rgba(255,255,255,0.92)', mid: 'rgba(255,255,255,0.62)', dim: 'rgba(255,255,255,0.34)', tick: 'rgba(255,255,255,0.18)' },
  dark: { strong: 'rgba(10,12,14,0.88)', mid: 'rgba(10,12,14,0.58)', dim: 'rgba(10,12,14,0.32)', tick: 'rgba(10,12,14,0.16)' },
} as const;

export const glass = {
  rim: 'inset 1px 1px 0 rgba(255,255,255,0.22), inset -1px -1px 0 rgba(255,255,255,0.04)',
  shadow: '0 20px 60px rgba(0,0,0,0.25)',
  grainOpacity: 0.025,
  blur: 28,
  saturate: 1.6,
} as const;

export const tick = { width: 1.25, gap: 3, litAlpha: 0.9, unlitAlpha: 0.18 } as const;

/** Physics springs only (no linear easing). */
export const spring = {
  default: { stiffness: 260, damping: 30, mass: 1 },
  reveal: { stiffness: 320, damping: 28, mass: 0.9 },
  panel: { stiffness: 220, damping: 24, mass: 1 },
  /** Controls: segmented pills, toggles, tab indicator. */
  snappy: { stiffness: 520, damping: 36, mass: 0.8 },
  /** Bars, rings, content settling. */
  smooth: { stiffness: 220, damping: 28, mass: 1 },
  /** Celebrations: lands with a little bounce. */
  bouncy: { stiffness: 420, damping: 16, mass: 0.9 },
  /** Sheets and screens. */
  sheet: { stiffness: 340, damping: 34, mass: 1 },
} as const;

/** Rarity colours (system.css --r-*). */
export const rarityColor = { common: '#c9d2de', uncommon: '#22d683', rare: '#4da3ff', epic: '#b48cff', legendary: '#ffc53d' } as const;
