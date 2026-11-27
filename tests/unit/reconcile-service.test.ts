import { describe, expect, it, vi } from 'vitest';
import { fetchRazorpayPayments, runReconciliation, type ReconcileDeps } from '@/lib/reconcile-service';

const now = new Date('2026-11-28T20:00:00Z');
const deps = (o: Partial<ReconcileDeps> = {}): ReconcileDeps => ({
  fetchPayments: vi.fn(async () => []),
  ordersByRazorpayOrderIds: vi.fn(async () => []),
  paidOrdersSince: vi.fn(async () => []),
  saveMismatches: vi.fn(async (m) => m.length),
  ...o,
});

describe('runReconciliation', () => {
  it('looks back 48 hours and stops 30 minutes short of now', async () => {
    const d = deps();
    await runReconciliation(d, now);
    const [from, to] = (d.fetchPayments as ReturnType<typeof vi.fn>).mock.calls[0] as [number, number];
    expect(to).toBe(Math.floor(now.getTime() / 1000) - 1800);
    expect(Math.floor(now.getTime() / 1000) - from).toBe(48 * 3600);
  });
  it('records a payment with no order and skips the order lookup when there is nothing to look up', async () => {
    const d = deps({
      fetchPayments: vi.fn(async () => [
        { id: 'pay_1', orderId: null, amountPaise: 500, status: 'captured', refundedPaise: 0 },
      ]),
    });
    const r = await runReconciliation(d, now);
    expect(r).toEqual({ payments: 1, found: 1, added: 1 });
    expect(d.ordersByRazorpayOrderIds).not.toHaveBeenCalled();
  });
  it('saves nothing when all agree', async () => {
    const d = deps();
    expect(await runReconciliation(d, now)).toEqual({ payments: 0, found: 0, added: 0 });
    expect(d.saveMismatches).not.toHaveBeenCalled();
  });
});

describe('fetchRazorpayPayments', () => {
  const item = (i: number) => ({
    id: `pay_${i}`,
    order_id: `order_${i}`,
    amount: 100,
    status: 'captured',
    amount_refunded: 0,
  });
  it('pages 100 at a time and maps fields', async () => {
    const f = vi.fn(async (url: string) =>
      Response.json({
        items: url.includes('skip=0') ? Array.from({ length: 100 }, (_, i) => item(i)) : [item(100)],
      }),
    );
    const out = await fetchRazorpayPayments('k', 's', 1, 2, f as unknown as typeof fetch);
    expect(out).toHaveLength(101);
    expect(out[0]).toEqual({
      id: 'pay_0',
      orderId: 'order_0',
      amountPaise: 100,
      status: 'captured',
      refundedPaise: 0,
    });
    expect(f).toHaveBeenCalledTimes(2);
  });
  it('throws on an API error rather than reporting a clean night', async () => {
    await expect(
      fetchRazorpayPayments('k', 's', 1, 2, (async () => new Response('', { status: 401 })) as typeof fetch),
    ).rejects.toThrow('401');
  });
  it('throws if the page limit is hit, since the comparison would be incomplete', async () => {
    const f = async () => Response.json({ items: Array.from({ length: 100 }, (_, i) => item(i)) });
    await expect(fetchRazorpayPayments('k', 's', 1, 2, f as unknown as typeof fetch, 2)).rejects.toThrow(
      'limit',
    );
  });
});
