/**
 * Symmetry maths for the sketch pad (FR-CM-02). Pure so it can be tested; the canvas code only calls it.
 * A stroke point is mirrored across `folds` axes: rotate by 360/folds, and also reflect, for mandala-style symmetry.
 */
export interface Pt {
  x: number;
  y: number;
}

export const MIN_FOLDS = 4;
export const MAX_FOLDS = 24;
export const clampFolds = (n: number): number =>
  Math.min(MAX_FOLDS, Math.max(MIN_FOLDS, Math.round(Number.isFinite(n) ? n : 8)));

/** All copies of a point about a centre: `folds` rotations, and (when mirror) a reflection of each. */
export function symmetricPoints(p: Pt, centre: Pt, folds: number, mirror = true): Pt[] {
  const n = clampFolds(folds);
  const dx = p.x - centre.x;
  const dy = p.y - centre.y;
  const out: Pt[] = [];
  for (let i = 0; i < n; i++) {
    const a = (2 * Math.PI * i) / n;
    const c = Math.cos(a);
    const s = Math.sin(a);
    out.push({ x: centre.x + dx * c - dy * s, y: centre.y + dx * s + dy * c });
    if (mirror) out.push({ x: centre.x + dx * c + dy * s, y: centre.y + dx * s - dy * c });
  }
  return out;
}
