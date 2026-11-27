import { describe, expect, it } from 'vitest';
import type { Offer } from '@/lib/offers';
import { priceCart, type PriceCartInput, type PricedLine } from '@/lib/pricing';

const offer = (o: Partial<Offer>): Offer => ({
  id: 'o',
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

const line = (id: string, price: number, extra: Partial<PricedLine> = {}): PricedLine => ({
  variantId: id,
  artworkId: `a-${id}`,
  seriesId: null,
  collectionIds: [],
  isOriginal: false,
  pricePaise: price,
  qty: 1,
  sizeBand: 'S',
  ...extra,
});

const base = (p: Partial<PriceCartInput>): PriceCartInput => ({
  lines: [],
  automaticOffers: [],
  enteredCode: null,
  shipping: { rates_paise: { S: 15000, M: 25000, L: 40000 }, free_threshold_paise: 500000 },
  now: new Date('2026-12-01'),
  customerId: null,
  isFirstOrder: true,
  ...p,
});

describe('priceCart', () => {
  it('adds shipping below the free threshold', () => {
    const t = priceCart(base({ lines: [line('a', 180000), line('b', 320000, { sizeBand: 'M', qty: 1 })] }));
    expect(t).toMatchObject({
      subtotalPaise: 500000,
      discountPaise: 0,
      shippingPaise: 0,
      totalPaise: 500000,
    });
    const t2 = priceCart(base({ lines: [line('a', 180000)] }));
    expect(t2).toMatchObject({ shippingPaise: 15000, totalPaise: 195000, awayFromFreeShippingPaise: 320000 });
  });

  it('applies the best offer, names it, and charges shipping if the discount drops below the threshold', () => {
    const t = priceCart(
      base({
        lines: [line('a', 500000)],
        automaticOffers: [offer({ id: 'auto', name: 'Festive 10%' })],
      }),
    );
    expect(t).toMatchObject({
      subtotalPaise: 500000,
      discountPaise: 50000,
      shippingPaise: 15000,
      totalPaise: 465000,
      appliedOffer: { id: 'auto', name: 'Festive 10%', code: null, freeShipping: false },
    });
    expect(t.lineDiscounts.get('a')).toBe(50000);
  });

  it('explains why a typed code was not used', () => {
    const t = priceCart(
      base({
        lines: [line('a', 100000)],
        enteredCode: { code: 'BIG', offer: offer({ code: 'BIG', minOrderPaise: 1_000_000 }) },
      }),
    );
    expect(t.appliedOffer).toBeNull();
    expect(t.codeMessage).toContain('₹10,000');
  });

  it('says when an automatic offer beat a valid code', () => {
    const t = priceCart(
      base({
        lines: [line('a', 100000)],
        automaticOffers: [offer({ id: 'auto', name: 'Diwali 20%', value: 20 })],
        enteredCode: { code: 'FIVE', offer: offer({ id: 'c', code: 'FIVE', value: 5 }) },
      }),
    );
    expect(t.appliedOffer?.id).toBe('auto');
    expect(t.codeMessage).toContain('Diwali 20%');
  });

  it('waives shipping for a free-shipping offer', () => {
    const t = priceCart(
      base({
        lines: [line('a', 100000, { sizeBand: 'L' })],
        automaticOffers: [offer({ kind: 'free_shipping' })],
      }),
    );
    expect(t).toMatchObject({ shippingPaise: 0, totalPaise: 100000, appliedOffer: { freeShipping: true } });
  });

  it('refuses impossible carts', () => {
    expect(() => priceCart(base({ lines: [line('o', 100, { isOriginal: true, qty: 2 })] }))).toThrow(
      /original/,
    );
    expect(() => priceCart(base({ lines: [line('a', 100, { qty: 0 })] }))).toThrow(RangeError);
    expect(() => priceCart(base({ lines: [line('a', 1.5)] }))).toThrow(RangeError);
  });
});
