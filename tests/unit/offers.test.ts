import { describe, expect, it } from 'vitest';
import {
  allocateDiscount,
  eligibleLines,
  evaluateOffer,
  rejectMessage,
  selectBestOffer,
  type CartLine,
  type Offer,
  type OfferContext,
  type RejectReason,
} from '@/lib/offers';

const offer = (o: Partial<Offer>): Offer => ({
  id: o.id ?? 'o1',
  name: 'Offer',
  code: null,
  kind: 'percent',
  value: 10,
  buyN: null,
  maxDiscountPaise: null,
  minOrderPaise: 0,
  scope: 'all',
  scopeIds: [],
  includeOriginals: false,
  firstOrderOnly: false,
  membersOnly: false,
  customerId: null,
  startsAt: null,
  endsAt: null,
  active: true,
  ...o,
});

const print = (id: string, price = 180000, qty = 1, extra: Partial<CartLine> = {}): CartLine => ({
  variantId: id,
  artworkId: `a-${id}`,
  seriesId: null,
  collectionIds: [],
  isOriginal: false,
  pricePaise: price,
  qty,
  ...extra,
});
const original = (id: string, price = 3200000): CartLine => ({ ...print(id, price), isOriginal: true });

const ctx: OfferContext = {
  now: new Date('2026-12-01T10:00:00+05:30'),
  customerId: null,
  isFirstOrder: true,
  shippingPaise: 25000,
};

describe('eligibleLines', () => {
  it('excludes originals from automatic offers by default (FR-OF-05)', () => {
    const lines = [print('p'), original('o')];
    expect(eligibleLines(offer({}), lines).map((l) => l.variantId)).toEqual(['p']);
    expect(eligibleLines(offer({ includeOriginals: true }), lines)).toHaveLength(2);
    expect(eligibleLines(offer({ code: 'CODE' }), lines)).toHaveLength(2);
  });

  it('filters by every scope (FR-OF-04)', () => {
    const lines = [
      print('p1', 100, 1, { artworkId: 'A', seriesId: 'S', collectionIds: ['C'] }),
      print('p2', 100, 1, { artworkId: 'B' }),
      original('o'),
    ];
    const ids = (o: Partial<Offer>) =>
      eligibleLines(offer({ code: 'X', ...o }), lines).map((l) => l.variantId);
    expect(ids({ scope: 'prints' })).toEqual(['p1', 'p2']);
    expect(ids({ scope: 'originals' })).toEqual(['o']);
    expect(ids({ scope: 'artworks', scopeIds: ['B'] })).toEqual(['p2']);
    expect(ids({ scope: 'series', scopeIds: ['S'] })).toEqual(['p1']);
    expect(ids({ scope: 'collection', scopeIds: ['C'] })).toEqual(['p1']);
    expect(eligibleLines(offer({ scope: 'originals' }), lines).map((l) => l.variantId)).toEqual(['o']);
  });
});

describe('evaluateOffer', () => {
  it('applies a percentage with a cap', () => {
    const r = evaluateOffer(offer({ value: 20, maxDiscountPaise: 50000 }), [print('p', 400000)], ctx);
    expect(r).toMatchObject({ ok: true, discountPaise: 50000, savingPaise: 50000 });
  });

  it('applies a flat amount but never more than the eligible value', () => {
    expect(evaluateOffer(offer({ kind: 'flat', value: 50000 }), [print('p', 30000)], ctx)).toMatchObject({
      ok: true,
      discountPaise: 30000,
    });
  });

  it('values free shipping at the shipping charge', () => {
    const r = evaluateOffer(offer({ kind: 'free_shipping', value: 0 }), [print('p')], ctx);
    expect(r).toMatchObject({ ok: true, discountPaise: 0, freeShipping: true, savingPaise: 25000 });
  });

  it('applies buy-N only when enough eligible items are in the cart', () => {
    const o = offer({ kind: 'buy_n', buyN: 3, value: 15, scope: 'prints' });
    expect(evaluateOffer(o, [print('a', 100000, 2)], ctx)).toMatchObject({
      ok: false,
      reason: 'not_applicable',
    });
    expect(evaluateOffer(o, [print('a', 100000, 2), print('b', 100000)], ctx)).toMatchObject({
      ok: true,
      discountPaise: 45000,
    });
  });

  it.each<[Partial<Offer>, Partial<OfferContext>, RejectReason]>([
    [{ active: false }, {}, 'not_found'],
    [{ startsAt: new Date('2026-12-05') }, {}, 'not_started'],
    [{ endsAt: new Date('2026-11-30') }, {}, 'expired'],
    [{ minOrderPaise: 1_000_000 }, {}, 'min_not_met'],
    [{ membersOnly: true }, {}, 'members_only'],
    [{ firstOrderOnly: true }, { isFirstOrder: false }, 'first_order_only'],
    [{ customerId: 'someone-else' }, { customerId: 'me' }, 'not_yours'],
    [{ scope: 'artworks', scopeIds: ['zzz'] }, {}, 'not_applicable'],
  ])('rejects %o with %s (FR-OF-08)', (o, c, reason) => {
    expect(evaluateOffer(offer(o), [print('p')], { ...ctx, ...c })).toMatchObject({ ok: false, reason });
  });

  it('rejects an automatic offer that only matches originals', () => {
    expect(evaluateOffer(offer({}), [original('o')], ctx)).toMatchObject({
      ok: false,
      reason: 'not_applicable',
    });
  });

  it('treats the end time as exclusive', () => {
    expect(evaluateOffer(offer({ endsAt: ctx.now }), [print('p')], ctx)).toMatchObject({ reason: 'expired' });
  });
});

describe('selectBestOffer (FR-OF-06)', () => {
  const lines = [print('p', 400000)];

  it('uses the larger saving when a code and an automatic offer both apply (§10.2)', () => {
    const auto = offer({ id: 'auto', name: 'Diwali 15%', value: 15 });
    const code = offer({ id: 'code', code: 'TEN', value: 10 });
    const s = selectBestOffer([auto], { code: 'TEN', offer: code }, lines, ctx);
    expect(s.applied?.offer.id).toBe('auto');
    expect(s.codeBeaten).toBe(true);
    expect(s.codeResult?.ok).toBe(true);
  });

  it('prefers the typed code on a tie', () => {
    const auto = offer({ id: 'auto', value: 10 });
    const code = offer({ id: 'code', code: 'TEN', value: 10 });
    const s = selectBestOffer([auto], { code: 'TEN', offer: code }, lines, ctx);
    expect(s.applied?.offer.id).toBe('code');
    expect(s.codeBeaten).toBe(false);
  });

  it('reports an unknown code and still applies automatic offers', () => {
    const s = selectBestOffer([offer({ id: 'auto' })], { code: 'NOPE', offer: null }, lines, ctx);
    expect(s.codeResult).toEqual({ ok: false, offer: null, reason: 'not_found' });
    expect(s.applied?.offer.id).toBe('auto');
  });

  it('ignores coded offers passed in the automatic list and returns null when nothing applies', () => {
    const s = selectBestOffer([offer({ code: 'SECRET' })], null, lines, ctx);
    expect(s).toEqual({ applied: null, codeResult: null, codeBeaten: false });
  });
});

describe('allocateDiscount', () => {
  it('splits proportionally and always sums exactly', () => {
    const lines = [print('a', 100), print('b', 100), print('c', 100), original('o', 999)];
    const eligible = lines.slice(0, 3);
    const parts = allocateDiscount(100, lines, eligible);
    expect([...parts.values()].reduce((x, y) => x + y, 0)).toBe(100);
    expect(parts.get('o')).toBe(0);
    expect([parts.get('a'), parts.get('b'), parts.get('c')].sort()).toEqual([33, 33, 34]);
  });

  it('returns zeros when there is nothing to split', () => {
    expect([...allocateDiscount(0, [print('a')], [print('a')]).values()]).toEqual([0]);
  });
});

describe('rejectMessage', () => {
  it('has a message for every reason', () => {
    const reasons: RejectReason[] = [
      'not_found',
      'not_started',
      'expired',
      'min_not_met',
      'members_only',
      'first_order_only',
      'not_yours',
      'not_applicable',
      'used_up',
      'already_used',
    ];
    for (const r of reasons) expect(rejectMessage(r).length).toBeGreaterThan(10);
    expect(rejectMessage('min_not_met', offer({ minOrderPaise: 250000 }))).toContain('₹2,500');
    expect(
      rejectMessage('not_started', offer({ startsAt: new Date('2026-12-05T00:00:00+05:30') })),
    ).toContain('December');
  });
});
