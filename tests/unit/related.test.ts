import { describe, expect, it } from 'vitest';
import { fixtureArtworks } from '@/data/fixtures';
import { relatedArtworks } from '@/lib/related';

const by = (slug: string) => {
  const a = fixtureArtworks.find((x) => x.slug === slug);
  if (!a) throw new Error(slug);
  return a;
};

describe('relatedArtworks', () => {
  it('ranks the same series first, then shared colours, and excludes itself', () => {
    const r = relatedArtworks(by('lotus-of-stillness'), fixtureArtworks).map((a) => a.slug);
    expect(r).not.toContain('lotus-of-stillness');
    expect(r[0]).toBe('midnight-bloom'); // same "Lotus" series
    expect(r).toContain('saffron-wheel'); // shares gold
  });

  it('drops works with nothing in common and respects the limit', () => {
    expect(relatedArtworks(by('lotus-of-stillness'), fixtureArtworks, 1)).toHaveLength(1);
    const lonely = { ...by('moon-garden'), series: null, dominantColours: ['purple'] };
    expect(relatedArtworks(lonely, fixtureArtworks)).toEqual([]);
  });
});
