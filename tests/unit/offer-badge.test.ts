import { describe, expect, it } from 'vitest';
import { announcementLive, badgeFor } from '@/lib/offer-badge';
import type { Offer } from '@/lib/offers';
import type { Artwork } from '@/lib/types';

const now = new Date('2026-11-28T00:00:00Z');
const offer = (o: Partial<Offer> = {}): Offer => ({
  id: 'o1',
  name: 'Festive',
  code: null,
  kind: 'percent',
  value: 10,
  buyN: null,
  maxDiscountPaise: null,
  minOrderPaise: 0,
  scope: 'prints',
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
const art = (o: Partial<Artwork> = {}): Artwork =>
  ({
    id: 'a1',
    slug: 's',
    title: 'T',
    type: 'original',
    status: 'published',
    series: { id: 'ser1', slug: 'lotus', name: 'Lotus' },
    variants: [
      { id: 'vo', label: 'Original', pricePaise: 3200000, stock: 1, sizeBand: 'M', isOriginal: true },
      { id: 'vp', label: 'A4 print', pricePaise: 180000, stock: 5, sizeBand: 'S', isOriginal: false },
    ],
    images: [],
    ...o,
  }) as unknown as Artwork;

describe('badgeFor', () => {
  it('badges an artwork with an eligible print and shows the discounted unit price', () => {
    expect(badgeFor(art(), [offer()], now)).toEqual({
      label: '10% off',
      offerName: 'Festive',
      discountedPaise: 162000,
      originalPaise: 180000,
      variantLabel: 'A4 print',
    });
  });
  it('does not badge when nothing in stock qualifies (prints sold out, offer prints-only)', () => {
    const a = art({
      variants: [
        { id: 'vo', label: 'Original', pricePaise: 3200000, stock: 1, sizeBand: 'M', isOriginal: true },
      ],
    });
    expect(badgeFor(a, [offer()], now)).toBeNull();
  });
  it('excludes originals from automatic offers unless the offer opts in (FR-OF-05)', () => {
    const a = art({
      variants: [
        { id: 'vo', label: 'Original', pricePaise: 3200000, stock: 1, sizeBand: 'M', isOriginal: true },
      ],
    });
    expect(badgeFor(a, [offer({ scope: 'all' })], now)).toBeNull();
    expect(badgeFor(a, [offer({ scope: 'all', includeOriginals: true })], now)?.discountedPaise).toBe(
      2880000,
    );
  });
  it('respects scope, dates and the minimum order', () => {
    expect(badgeFor(art(), [offer({ scope: 'series', scopeIds: ['other'] })], now)).toBeNull();
    expect(badgeFor(art(), [offer({ scope: 'series', scopeIds: ['ser1'] })], now)).not.toBeNull();
    expect(badgeFor(art(), [offer({ endsAt: new Date('2026-11-01') })], now)).toBeNull();
    const min = badgeFor(art(), [offer({ minOrderPaise: 500000 })], now);
    expect(min).toBeNull(); // one unit can't meet the minimum, so the cart would refuse it
  });
  it('picks the biggest saving and labels flat, free-shipping and buy-N offers', () => {
    const b = badgeFor(art(), [offer({ value: 5 }), offer({ id: 'o2', name: 'Big', value: 20 })], now);
    expect(b?.offerName).toBe('Big');
    expect(badgeFor(art(), [offer({ kind: 'flat', value: 10000 })], now)?.label).toBe('₹100 off');
    expect(badgeFor(art(), [offer({ kind: 'free_shipping', value: 0 })], now)).toMatchObject({
      label: 'Free shipping',
      discountedPaise: null,
    });
  });
  it('gives a buy-N offer a badge without a one-unit price', () => {
    const b = badgeFor(art(), [offer({ kind: 'buy_n', buyN: 3, value: 15 })], now);
    expect(b).toMatchObject({ label: 'Buy 3, get 15% off', discountedPaise: null });
  });
});

describe('announcementLive', () => {
  const a = { enabled: true, text: 'Diwali sale', starts_at: null, ends_at: null };
  it('needs to be enabled with text and inside its window', () => {
    expect(announcementLive(a, now)).toBe(true);
    expect(announcementLive({ ...a, enabled: false }, now)).toBe(false);
    expect(announcementLive({ ...a, text: '  ' }, now)).toBe(false);
    expect(announcementLive({ ...a, starts_at: '2026-12-01T00:00:00Z' }, now)).toBe(false);
    expect(announcementLive({ ...a, ends_at: '2026-11-27T00:00:00Z' }, now)).toBe(false);
  });
});
