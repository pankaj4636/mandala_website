import { describe, expect, it, vi } from 'vitest';
import { createRazorpayGateway, toOffer } from '@/lib/checkout-supabase';

describe('createRazorpayGateway', () => {
  const req = { amount: 5000, currency: 'INR' as const, receipt: 'MA-1', notes: {} };
  it('posts with basic auth and returns the order id', async () => {
    const f = vi.fn(async () => new Response(JSON.stringify({ id: 'order_9' }), { status: 200 }));
    expect(await createRazorpayGateway('key', 'sec', f as never).createOrder(req)).toEqual({ id: 'order_9' });
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://api.razorpay.com/v1/orders');
    expect((init.headers as Record<string, string>)['Authorization']).toBe(`Basic ${btoa('key:sec')}`);
    expect(JSON.parse(init.body as string).amount).toBe(5000);
  });
  it('throws on an error status or a missing id', async () => {
    const bad = vi.fn(async () => new Response('{}', { status: 400 }));
    await expect(createRazorpayGateway('k', 's', bad as never).createOrder(req)).rejects.toThrow('400');
    const noId = vi.fn(async () => new Response('{}', { status: 200 }));
    await expect(createRazorpayGateway('k', 's', noId as never).createOrder(req)).rejects.toThrow(
      'no order id',
    );
  });
});

describe('toOffer', () => {
  it('maps database columns and parses dates', () => {
    const o = toOffer({
      id: 'o',
      name: 'Diwali',
      code: null,
      kind: 'percent',
      value: 10,
      buy_n: null,
      max_discount_paise: null,
      min_order_paise: 0,
      scope: 'all',
      scope_ids: [],
      include_originals: false,
      first_order_only: false,
      members_only: false,
      customer_id: null,
      starts_at: '2026-11-01T00:00:00Z',
      ends_at: null,
      active: true,
    });
    expect(o.startsAt).toEqual(new Date('2026-11-01T00:00:00Z'));
    expect(o).toMatchObject({ endsAt: null, includeOriginals: false, value: 10 });
  });
});
