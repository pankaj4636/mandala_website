import { describe, expect, it } from 'vitest';
import { largestBand, quoteShipping, type ShippingSettings } from '@/lib/shipping';

const settings: ShippingSettings = {
  rates_paise: { S: 15000, M: 25000, L: 40000 },
  free_threshold_paise: 500000,
};

describe('largestBand', () => {
  it('picks the biggest parcel size', () => {
    expect(largestBand(['S', 'L', 'M'])).toBe('L');
    expect(largestBand(['S', 'S'])).toBe('S');
    expect(largestBand([])).toBeNull();
  });
});

describe('quoteShipping', () => {
  it('charges the rate of the largest band once', () => {
    expect(quoteShipping(['S', 'M'], 300000, settings)).toEqual({
      shippingPaise: 25000,
      free: false,
      awayFromFreePaise: 200000,
    });
  });

  it('is free at or above the threshold', () => {
    expect(quoteShipping(['L'], 500000, settings).free).toBe(true);
    expect(quoteShipping(['L'], 500000, settings).shippingPaise).toBe(0);
  });

  it('is free with a free-shipping offer below the threshold', () => {
    expect(quoteShipping(['M'], 1000, settings, { freeShippingOffer: true }).shippingPaise).toBe(0);
  });

  it('costs nothing for an empty cart', () => {
    expect(quoteShipping([], 0, settings)).toEqual({
      shippingPaise: 0,
      free: false,
      awayFromFreePaise: null,
    });
  });

  it('never offers free shipping when the threshold is disabled', () => {
    const q = quoteShipping(['S'], 10_000_000, { ...settings, free_threshold_paise: null });
    expect(q).toEqual({ shippingPaise: 15000, free: false, awayFromFreePaise: null });
  });

  it('rejects a bad subtotal', () => {
    expect(() => quoteShipping(['S'], -1, settings)).toThrow(RangeError);
  });
});
