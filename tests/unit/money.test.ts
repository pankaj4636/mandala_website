import { describe, expect, it } from 'vitest';
import { assertPaise, formatINR, percentOf, rupeesToPaise } from '@/lib/money';

describe('formatINR', () => {
  it('uses Indian digit grouping without decimals for whole rupees', () => {
    expect(formatINR(1_250_000)).toBe('₹12,500');
    expect(formatINR(1_25_00_000_00)).toBe('₹1,25,00,000');
    expect(formatINR(0)).toBe('₹0');
  });
  it('keeps two decimals when there are paise', () => {
    expect(formatINR(9950)).toBe('₹99.50');
  });
  it('rejects fractional or negative paise', () => {
    expect(() => formatINR(10.5)).toThrow(RangeError);
    expect(() => formatINR(-1)).toThrow(RangeError);
  });
});

describe('rupeesToPaise', () => {
  it('converts and rounds float noise', () => {
    expect(rupeesToPaise(12500)).toBe(1_250_000);
    expect(rupeesToPaise(0.1 + 0.2)).toBe(30);
  });
});

describe('percentOf', () => {
  it('rounds down to whole paise', () => {
    expect(percentOf(999, 10)).toBe(99);
    expect(percentOf(1_000_00, 5)).toBe(50_00);
  });
  it('rejects out-of-range percentages', () => {
    expect(() => percentOf(100, 101)).toThrow(RangeError);
    expect(() => percentOf(100, -1)).toThrow(RangeError);
  });
});

describe('assertPaise', () => {
  it('accepts safe integers', () => {
    expect(() => assertPaise(0)).not.toThrow();
    expect(() => assertPaise(Number.MAX_SAFE_INTEGER + 1)).toThrow();
  });
});
