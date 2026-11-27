import { describe, expect, it } from 'vitest';
import { WALL_SCENES, placeArtwork } from '@/lib/wall-preview';

const [sofa, , consoleScene] = WALL_SCENES as [
  (typeof WALL_SCENES)[0],
  (typeof WALL_SCENES)[1],
  (typeof WALL_SCENES)[2],
];
const box = (w: number, h: number, scene = sofa) => {
  const b = placeArtwork(scene, w, h);
  if (!b) throw new Error('expected a placement');
  return b;
};

describe('placeArtwork', () => {
  it('draws at true scale: a 60 x 60 cm piece on a 300 cm wall is a fifth of the width', () => {
    const b = placeArtwork(sofa, 60, 60);
    expect(b?.width).toBeCloseTo(20);
    expect(b?.height).toBeCloseTo(25);
  });
  it('centres on the scene anchor', () => {
    const b = box(60, 60);
    expect(b.left + b.width / 2).toBeCloseTo(50);
    expect(b.top + b.height / 2).toBeCloseTo(36);
  });
  it('a bigger piece covers more of the same wall', () => {
    expect(box(90, 90).width).toBeGreaterThan(box(30, 30).width);
  });
  it('the same piece looks larger on a narrower wall', () => {
    expect(box(60, 60, consoleScene).width).toBeGreaterThan(box(60, 60).width);
  });
  it('gives up on missing, zero or wall-sized dimensions', () => {
    expect(placeArtwork(sofa, null, 40)).toBeNull();
    expect(placeArtwork(sofa, 0, 40)).toBeNull();
    expect(placeArtwork(sofa, 400, 100)).toBeNull();
  });
});
