import { describe, expect, it, vi } from 'vitest';
import {
  normaliseItems,
  startCheckout,
  type CheckoutRepo,
  type PaymentGateway,
  type VariantRecord,
} from '@/lib/checkout-service';

const customer = {
  name: 'Asha Rao',
  email: 'a@b.in',
  phone: '9876543210',
  line1: '12 MG Road',
  city: 'Pune',
  state: 'Maharashtra',
  pincode: '411001',
};
const v = (o: Partial<VariantRecord> = {}): VariantRecord => ({
  variantId: 'p1',
  artworkId: 'a1',
  seriesId: null,
  collectionIds: [],
  isOriginal: false,
  pricePaise: 180000,
  qty: 1,
  sizeBand: 'S',
  title: 'Lotus',
  label: 'A4 print',
  stock: 5,
  purchasable: true,
  ...o,
});

function setup(records: VariantRecord[], over: Partial<CheckoutRepo> = {}, gw?: PaymentGateway) {
  const repo: CheckoutRepo = {
    loadVariants: vi.fn(async (ids) => records.filter((r) => ids.includes(r.variantId))),
    loadPricingContext: vi.fn(async () => ({
      automaticOffers: [],
      shipping: { rates_paise: { S: 15000, M: 25000, L: 40000 }, free_threshold_paise: 500000 },
      isFirstOrder: true,
    })),
    createOrder: vi.fn(async () => ({ id: 'o1', number: 'MA-2026-0001', accessToken: 'tok' })),
    reserve: vi.fn(async () => true),
    releaseOrder: vi.fn(async () => undefined),
    attachRazorpayOrder: vi.fn(async () => undefined),
    ...over,
  };
  const gateway: PaymentGateway = gw ?? { createOrder: vi.fn(async () => ({ id: 'order_rzp' })) };
  return { repo, gateway, ctx: { repo, gateway, customerId: null, now: new Date('2026-11-27T00:00:00Z') } };
}

describe('normaliseItems', () => {
  it('merges duplicates, caps quantity and rejects junk', () => {
    expect(
      normaliseItems([
        { variantId: 'a', qty: 2 },
        { variantId: 'a', qty: 3 },
      ]),
    ).toEqual([{ variantId: 'a', qty: 5 }]);
    expect(normaliseItems([{ variantId: 'a', qty: 99 }])).toEqual([{ variantId: 'a', qty: 10 }]);
    for (const bad of [
      [],
      null,
      [{ variantId: 'a', qty: 0 }],
      [{ variantId: 'a', qty: 1.5 }],
      [{ qty: 1 }],
      Array(21).fill({ variantId: 'a', qty: 1 }),
    ]) {
      expect(normaliseItems(bad)).toBeNull();
    }
  });
});

describe('startCheckout', () => {
  it('prices on the server, creates the order and the Razorpay order', async () => {
    const { ctx, repo, gateway } = setup([v()]);
    const r = await startCheckout({ customer, items: [{ variantId: 'p1', qty: 2 }] }, ctx);
    expect(r).toMatchObject({
      ok: true,
      orderId: 'o1',
      razorpayOrderId: 'order_rzp',
      totalPaise: 360000 + 15000,
    });
    expect(gateway.createOrder).toHaveBeenCalledWith(
      expect.objectContaining({ amount: 375000, receipt: 'MA-2026-0001' }),
    );
    expect(repo.attachRazorpayOrder).toHaveBeenCalledWith('o1', 'order_rzp');
    expect(repo.reserve).not.toHaveBeenCalled(); // prints are not held, only one-of-one originals
  });
  it('returns field errors for a bad form and does not touch the database', async () => {
    const { ctx, repo } = setup([v()]);
    const r = await startCheckout(
      { customer: { ...customer, pincode: '1' }, items: [{ variantId: 'p1', qty: 1 }] },
      ctx,
    );
    expect(r).toMatchObject({ ok: false, status: 400, fieldErrors: { pincode: expect.any(String) } });
    expect(repo.loadVariants).not.toHaveBeenCalled();
  });
  it('rejects unavailable, sold-out and over-stock lines', async () => {
    expect(
      await startCheckout({ customer, items: [{ variantId: 'zzz', qty: 1 }] }, setup([v()]).ctx),
    ).toMatchObject({ ok: false, status: 409 });
    expect(
      await startCheckout(
        { customer, items: [{ variantId: 'p1', qty: 1 }] },
        setup([v({ purchasable: false })]).ctx,
      ),
    ).toMatchObject({ ok: false, status: 409 });
    expect(
      await startCheckout({ customer, items: [{ variantId: 'p1', qty: 1 }] }, setup([v({ stock: 0 })]).ctx),
    ).toMatchObject({ error: expect.stringContaining('sold out') });
    expect(
      await startCheckout({ customer, items: [{ variantId: 'p1', qty: 4 }] }, setup([v({ stock: 3 })]).ctx),
    ).toMatchObject({ error: expect.stringContaining('Only 3') });
  });
  it('ignores any price the browser might send', async () => {
    const { ctx, gateway } = setup([v()]);
    await startCheckout({ customer, items: [{ variantId: 'p1', qty: 1, pricePaise: 1 } as never] }, ctx);
    expect(gateway.createOrder).toHaveBeenCalledWith(expect.objectContaining({ amount: 195000 }));
  });
  it('holds originals and releases the order if the hold fails', async () => {
    const orig = v({ variantId: 'o1', isOriginal: true, label: 'Original', pricePaise: 3200000, stock: 1 });
    const ok = setup([orig]);
    await startCheckout({ customer, items: [{ variantId: 'o1', qty: 1 }] }, ok.ctx);
    expect(ok.repo.reserve).toHaveBeenCalledWith('o1', 'o1');
    const taken = setup([orig], { reserve: vi.fn(async () => false) });
    const r = await startCheckout({ customer, items: [{ variantId: 'o1', qty: 1 }] }, taken.ctx);
    expect(r).toMatchObject({ ok: false, status: 409 });
    expect(taken.repo.releaseOrder).toHaveBeenCalledWith('o1', 'reservation_failed');
    expect(taken.gateway.createOrder).not.toHaveBeenCalled();
  });
  it('releases the order if the payment provider fails', async () => {
    const { ctx, repo } = setup(
      [v()],
      {},
      {
        createOrder: vi.fn(async () => {
          throw new Error('down');
        }),
      },
    );
    const r = await startCheckout({ customer, items: [{ variantId: 'p1', qty: 1 }] }, ctx);
    expect(r).toMatchObject({ ok: false, status: 502 });
    expect(repo.releaseOrder).toHaveBeenCalledWith('o1', 'gateway_failed');
    expect(repo.attachRazorpayOrder).not.toHaveBeenCalled();
  });
  it('refuses a quantity above one for an original', async () => {
    const { ctx } = setup([v({ variantId: 'o1', isOriginal: true, stock: 1 })]);
    expect(await startCheckout({ customer, items: [{ variantId: 'o1', qty: 2 }] }, ctx)).toMatchObject({
      ok: false,
      status: 400,
    });
  });
});
