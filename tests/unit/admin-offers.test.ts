import { describe, expect, it } from 'vitest';
import { EMPTY_OFFER, formFromOffer, generateCodes, planOffer, type OfferForm } from '@/lib/admin-offers';

const base: OfferForm = { ...EMPTY_OFFER, name: 'Festive prints' };
const errs = (f: OfferForm) => {
  const p = planOffer(f);
  return p.ok ? [] : p.errors;
};

describe('planOffer', () => {
  it('builds an automatic percent offer on prints', () => {
    const p = planOffer({ ...base, startsAt: '2026-12-01', endsAt: '2026-12-05' });
    expect(p.ok && p.row).toMatchObject({
      code: null,
      kind: 'percent',
      value: 10,
      scope: 'prints',
      include_originals: false,
      show_badge: true,
      starts_at: '2026-12-01T00:00:00+05:30',
      ends_at: '2026-12-05T23:59:59+05:30',
    });
  });
  it('uppercases codes and never badges a code-only offer', () => {
    const p = planOffer({ ...base, code: 'diwali-10', maxUses: '50', perCustomerLimit: '1' });
    expect(p.ok && p.row).toMatchObject({
      code: 'DIWALI-10',
      show_badge: false,
      max_uses: 50,
      per_customer_limit: 1,
    });
    expect(errs({ ...base, code: 'ab' }).join()).toContain('code');
  });
  it('stores flat discounts in paise and buy-N with its count', () => {
    expect(planOffer({ ...base, kind: 'flat', value: '250' })).toMatchObject({
      ok: true,
      row: { value: 25000 },
    });
    expect(planOffer({ ...base, kind: 'buy_n', buyN: '3', value: '15' })).toMatchObject({
      ok: true,
      row: { buy_n: 3, value: 15 },
    });
    expect(errs({ ...base, kind: 'buy_n', buyN: '1' }).join()).toContain('N');
    expect(errs({ ...base, kind: 'flat', value: '' }).join()).toContain('flat');
  });
  it('free shipping needs no value', () => {
    expect(planOffer({ ...base, kind: 'free_shipping', value: '' })).toMatchObject({
      ok: true,
      row: { value: 0 },
    });
  });
  it('rejects bad percentages, dates and scopes', () => {
    expect(errs({ ...base, value: '150' }).join()).toContain('percentage');
    expect(errs({ ...base, startsAt: '2026-12-09', endsAt: '2026-12-01' }).join()).toContain('end after');
    expect(errs({ ...base, scope: 'series', scopeIds: [] }).join()).toContain('at least one');
    expect(errs({ ...base, scope: 'originals', includeOriginals: false }).join()).toContain(
      'include originals',
    );
    expect(errs({ ...base, name: ' ' }).join()).toContain('name');
    expect(errs({ ...base, maxUses: '0' }).join()).toContain('Total uses');
  });
  it('keeps scope ids only for artwork, series and collection scopes', () => {
    expect(planOffer({ ...base, scope: 'prints', scopeIds: ['x'] })).toMatchObject({
      row: { scope_ids: [] },
    });
    expect(planOffer({ ...base, scope: 'series', scopeIds: ['s1'] })).toMatchObject({
      row: { scope_ids: ['s1'] },
    });
  });
  it('round-trips through the edit form', () => {
    const row = {
      name: 'X',
      code: null,
      kind: 'flat',
      value: 25000,
      buy_n: null,
      max_discount_paise: null,
      min_order_paise: 100000,
      scope: 'prints',
      scope_ids: [],
      include_originals: false,
      first_order_only: false,
      members_only: false,
      starts_at: '2026-12-01T00:00:00+05:30',
      ends_at: null,
      max_uses: null,
      per_customer_limit: null,
      show_badge: true,
      active: true,
    };
    const f = formFromOffer(row);
    expect(f).toMatchObject({ value: '250', minOrder: '1000', startsAt: '2026-12-01' });
    expect(planOffer(f)).toMatchObject({ ok: true, row: { value: 25000, min_order_paise: 100000 } });
  });
});

describe('generateCodes', () => {
  it('makes the requested number of unique, readable codes with the prefix', () => {
    const codes = generateCodes(25, 'thanks');
    expect(new Set(codes).size).toBe(25);
    for (const c of codes) expect(c).toMatch(/^THANKS-[A-HJKMNP-Z2-9]{8}$/);
  });
  it('limits the batch size, strips bad prefix characters and retries on collisions', () => {
    expect(generateCodes(9999, '')).toHaveLength(200);
    expect(generateCodes(1, 'a b!')[0]).toMatch(/^AB-/);
    let n = 0;
    const same = () => new Uint8Array(8).fill(n++ < 2 ? 1 : n);
    expect(generateCodes(2, '', same)).toHaveLength(2);
  });
});
