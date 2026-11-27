import { describe, expect, it } from 'vitest';
import { paiseToRupees, planCommissionEdit, rupeesToPaise } from '@/lib/admin-commissions';

describe('rupeesToPaise', () => {
  it('parses rupee amounts', () => {
    expect(rupeesToPaise('12,500')).toBe(1250000);
    expect(rupeesToPaise(' 99.5 ')).toBe(9950);
    expect(rupeesToPaise('')).toBeNull();
  });
  it('rejects junk, zero and negatives', () => {
    for (const bad of ['abc', '-5', '0', '1.234', '1e5']) expect(rupeesToPaise(bad)).toBeUndefined();
  });
  it('round-trips with paiseToRupees', () => {
    expect(paiseToRupees(1250000)).toBe('12500');
    expect(paiseToRupees(9950)).toBe('99.50');
    expect(paiseToRupees(null)).toBe('');
  });
});

describe('planCommissionEdit', () => {
  const base = { status: 'new' as const, quote: '', advance: '', notes: '' };
  it('builds a patch with paise and trimmed notes', () => {
    expect(
      planCommissionEdit({
        ...base,
        status: 'quoted',
        quote: '15000',
        advance: '5000',
        notes: ' call Friday ',
      }),
    ).toEqual({
      ok: true,
      patch: { status: 'quoted', quote_paise: 1500000, advance_paise: 500000, notes: 'call Friday' },
    });
  });
  it('refuses a quoted request without a quote, an advance above the quote, and bad numbers', () => {
    expect(planCommissionEdit({ ...base, status: 'quoted' })).toMatchObject({ ok: false });
    expect(planCommissionEdit({ ...base, quote: '1000', advance: '2000' })).toMatchObject({ ok: false });
    expect(planCommissionEdit({ ...base, quote: 'x' })).toMatchObject({ ok: false });
    expect(planCommissionEdit({ ...base, status: 'bogus' as never })).toMatchObject({ ok: false });
  });
});
