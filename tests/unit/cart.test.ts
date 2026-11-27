import { describe, expect, it } from 'vitest';
import {
  addItem,
  cartSubtotal,
  itemCount,
  loadCart,
  parseCart,
  removeItem,
  saveCart,
  setQty,
  type CartItem,
} from '@/lib/cart';

const base = {
  variantId: 'v1',
  artworkId: 'a1',
  slug: 's',
  title: 'T',
  variantLabel: 'A4 print',
  imageUrl: null,
  pricePaise: 180000,
  isOriginal: false,
  sizeBand: 'S' as const,
  seriesId: null,
  collectionIds: [],
  maxQty: 3,
};

describe('cart reducers', () => {
  it('adds a new line, then stacks to the stock limit', () => {
    let c: CartItem[] = addItem([], base);
    expect(c[0]?.qty).toBe(1);
    c = addItem(addItem(addItem(c, base), base), base);
    expect(c[0]?.qty).toBe(3);
  });
  it('keeps an original at quantity one', () => {
    const orig = { ...base, variantId: 'o1', isOriginal: true, maxQty: 1 };
    expect(addItem(addItem([], orig), orig)[0]?.qty).toBe(1);
    expect(setQty(addItem([], orig), 'o1', 5)[0]?.qty).toBe(1);
  });
  it('setQty clamps, floors and removes at zero', () => {
    const c = addItem([], base);
    expect(setQty(c, 'v1', 2.9)[0]?.qty).toBe(2);
    expect(setQty(c, 'v1', 99)[0]?.qty).toBe(3);
    expect(setQty(c, 'v1', 0)).toEqual([]);
    expect(setQty(c, 'v1', NaN)).toEqual([]);
  });
  it('counts and totals in paise', () => {
    const c = setQty(addItem([], base), 'v1', 2);
    expect(itemCount(c)).toBe(2);
    expect(cartSubtotal(c)).toBe(360000);
    expect(removeItem(c, 'v1')).toEqual([]);
  });
});

describe('cart storage', () => {
  it('round-trips and drops malformed data', () => {
    const mem = new Map<string, string>();
    const st = {
      getItem: (k: string) => mem.get(k) ?? null,
      setItem: (k: string, v: string) => void mem.set(k, v),
    };
    saveCart(addItem([], base), st);
    expect(loadCart(st)).toHaveLength(1);
    expect(parseCart('not json')).toEqual([]);
    expect(parseCart('{"a":1}')).toEqual([]);
    expect(parseCart(JSON.stringify([{ ...base, qty: 1, maxQty: 1 }, { variantId: 1 }]))).toHaveLength(1);
    expect(parseCart(JSON.stringify([{ ...base, pricePaise: 12.5, qty: 1 }]))).toEqual([]);
  });
  it('survives unavailable storage', () => {
    const bad = {
      getItem: () => {
        throw new Error('denied');
      },
      setItem: () => {
        throw new Error('denied');
      },
    };
    expect(loadCart(bad)).toEqual([]);
    expect(() => saveCart([], bad)).not.toThrow();
  });
});
