import { describe, expect, it } from 'vitest';
import { fixtureArtworks } from '@/data/fixtures';
import { fromPricePaise, isSold, mainImage, originalVariant } from '@/lib/types';

const bySlug = (s: string) => {
  const a = fixtureArtworks.find((x) => x.slug === s);
  if (!a) throw new Error(`no fixture ${s}`);
  return a;
};

describe('artwork helpers', () => {
  it('finds the original and main image', () => {
    expect(originalVariant(bySlug('lotus-of-stillness'))?.label).toBe('Original');
    expect(originalVariant(bySlug('midnight-bloom'))).toBeNull();
    expect(mainImage(bySlug('sun-within'))?.kind).toBe('main');
    expect(mainImage({ ...bySlug('sun-within'), images: [] })).toBeNull();
  });

  it('reports the lowest available price, falling back to sold-out variants', () => {
    expect(fromPricePaise(bySlug('lotus-of-stillness'))).toBe(180000);
    expect(fromPricePaise(bySlug('the-quiet-centre'))).toBe(1800000);
    expect(fromPricePaise({ ...bySlug('sun-within'), variants: [] })).toBeNull();
  });

  it('marks sold work', () => {
    expect(isSold(bySlug('the-quiet-centre'))).toBe(true);
    expect(isSold(bySlug('sun-within'))).toBe(false);
  });

  it('fixtures have alt text on every image (FR-SE-04)', () => {
    for (const a of fixtureArtworks) for (const i of a.images) expect(i.alt.length).toBeGreaterThan(5);
  });
});
