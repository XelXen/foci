// The tokens scripts need. Everything else is in system.css (docs/design/tokens.md).

/** The pill's hairline ticks. */
export const tick = { width: 1.25, gap: 3, litAlpha: 0.9, unlitAlpha: 0.18 } as const;

/** Springs, never linear easing. */
export const spring = {
  default: { stiffness: 260, damping: 30, mass: 1 },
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
