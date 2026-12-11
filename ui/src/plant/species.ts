// Species tints: luminous, nearly monochrome (PLAN.md §1.10). Health shows as
// saturation and droop, never as loud colour.
export type Tint = { wood: [number, number, number]; leaf: [number, number, number] };

/** OKLCH triples [L, C, H]. */
export const species: Record<string, Tint> = {
  'species.oak': { wood: [0.9, 0.03, 150], leaf: [0.9, 0.11, 150] },
  'species.cherry': { wood: [0.88, 0.03, 20], leaf: [0.88, 0.09, 355] },
  'species.maple': { wood: [0.88, 0.03, 60], leaf: [0.84, 0.13, 45] },
  'species.pine': { wood: [0.86, 0.03, 190], leaf: [0.8, 0.09, 185] },
  'species.ginkgo': { wood: [0.9, 0.03, 100], leaf: [0.92, 0.13, 100] },
};

export function tintOf(id: string): Tint {
  return species[id] ?? species['species.oak']!;
}

/** Health → chroma scale: a sick tree goes grey, not brown. */
export function oklch([l, c, h]: [number, number, number], health: number, alpha: number): string {
  const k = 0.25 + 0.75 * Math.min(1, Math.max(0, health));
  return `oklch(${l} ${(c * k).toFixed(3)} ${h} / ${alpha.toFixed(3)})`;
}
