import { describe, expect, it } from 'vitest';
import {
  loadWishlist,
  mergeWishlists,
  parseWishlist,
  saveWishlist,
  toInsert,
  toggleId,
} from '@/lib/wishlist';

describe('wishlist', () => {
  it('parses defensively: dedupes, drops non-strings, survives junk', () => {
    expect(parseWishlist(JSON.stringify(['a', 'a', 3, '', 'b']))).toEqual(['a', 'b']);
    expect(parseWishlist('nope')).toEqual([]);
    expect(parseWishlist('{"a":1}')).toEqual([]);
    expect(parseWishlist(null)).toEqual([]);
    expect(parseWishlist(JSON.stringify(['x'.repeat(65)]))).toEqual([]);
  });
  it('toggles an id on and off', () => {
    expect(toggleId(['a'], 'b')).toEqual(['a', 'b']);
    expect(toggleId(['a', 'b'], 'a')).toEqual(['b']);
  });
  it('caps the list, keeping the newest', () => {
    const big = Array.from({ length: 200 }, (_, i) => `id${i}`);
    const out = toggleId(big, 'new');
    expect(out).toHaveLength(200);
    expect(out.at(-1)).toBe('new');
    expect(out).not.toContain('id0');
  });
  it('merges with saved order first and finds what is new to save', () => {
    expect(mergeWishlists(['a', 'b'], ['b', 'c'])).toEqual(['a', 'b', 'c']);
    expect(toInsert(['a', 'b'], ['b', 'c', 'd'])).toEqual(['c', 'd']);
  });
  it('round-trips through storage and tolerates a broken one', () => {
    const mem = new Map<string, string>();
    const st = {
      getItem: (k: string) => mem.get(k) ?? null,
      setItem: (k: string, v: string) => void mem.set(k, v),
    };
    saveWishlist(['a', 'b'], st);
    expect(loadWishlist(st)).toEqual(['a', 'b']);
    const bad = {
      getItem: () => {
        throw new Error('x');
      },
      setItem: () => {
        throw new Error('x');
      },
    };
    expect(loadWishlist(bad)).toEqual([]);
    expect(() => saveWishlist(['a'], bad)).not.toThrow();
    expect(loadWishlist(null)).toEqual([]);
  });
});
