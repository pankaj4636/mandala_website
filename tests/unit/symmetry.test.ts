import { describe, expect, it } from 'vitest';
import { clampFolds, symmetricPoints } from '@/lib/symmetry';

describe('clampFolds', () => {
  it('keeps 4 to 24 and rounds', () => {
    expect([clampFolds(2), clampFolds(8.4), clampFolds(99), clampFolds(NaN)]).toEqual([4, 8, 24, 8]);
  });
});

describe('symmetricPoints', () => {
  const c = { x: 0, y: 0 };
  it('gives folds × 2 points with mirroring, folds without', () => {
    expect(symmetricPoints({ x: 10, y: 0 }, c, 6)).toHaveLength(12);
    expect(symmetricPoints({ x: 10, y: 0 }, c, 6, false)).toHaveLength(6);
  });
  it('keeps every copy at the same distance from the centre', () => {
    for (const q of symmetricPoints({ x: 3, y: 4 }, c, 12)) expect(Math.hypot(q.x, q.y)).toBeCloseTo(5, 9);
  });
  it('a 4-fold rotation of (10,0) lands on the axes', () => {
    const pts = symmetricPoints({ x: 10, y: 0 }, c, 4, false).map((p) => [
      Math.round(p.x) || 0,
      Math.round(p.y) || 0,
    ]);
    expect(pts).toEqual([
      [10, 0],
      [0, 10],
      [-10, 0],
      [0, -10],
    ]);
  });
  it('rotates about a given centre', () => {
    const pts = symmetricPoints({ x: 110, y: 100 }, { x: 100, y: 100 }, 4, false);
    expect(Math.round(pts[1]?.x ?? 0)).toBe(100);
    expect(Math.round(pts[1]?.y ?? 0)).toBe(110);
  });
});
