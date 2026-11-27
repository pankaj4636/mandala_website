import { describe, expect, it, vi } from 'vitest';
import { artistNewOrder, customerReceipt, escapeHtml, orderLink, shippedNotice } from '@/lib/order-emails';
import type { OrderView } from '@/lib/order-view';
import { createResendSender } from '@/lib/resend';

const o: OrderView = {
  id: 'abc',
  number: 'MA-2026-0001',
  status: 'paid',
  buyerName: 'Asha <b>',
  email: 'a@b.in',
  totalPaise: 375000,
  subtotalPaise: 360000,
  shippingPaise: 15000,
  discountPaise: 0,
  razorpayOrderId: 'order_1',
  courier: 'Delhivery',
  trackingNo: 'T123',
  items: [
    { title: 'Lotus — A4 print', qty: 2, pricePaise: 180000, coaSerial: null },
    { title: 'Sun — Original', qty: 1, pricePaise: 1000, coaSerial: 'COA-2026-AB12CD34' },
  ],
};
const ctx = {
  siteName: 'Mandala Art',
  siteUrl: 'https://x.in/',
  artistEmail: 'artist@x.in',
  dispatchDays: 3,
};

describe('escapeHtml', () => {
  it('escapes the five dangerous characters', () =>
    expect(escapeHtml(`<a href="x">&'`)).toBe('&lt;a href=&quot;x&quot;&gt;&amp;&#39;'));
});

describe('customerReceipt', () => {
  const e = customerReceipt(o, 'tok en', ctx);
  it('addresses the buyer, lists items and totals, links the order', () => {
    expect(e.to).toBe('a@b.in');
    expect(e.subject).toBe('Order MA-2026-0001 confirmed');
    expect(e.text).toContain('× 2');
    expect(e.text).toContain('Total paid: ₹3,750');
    expect(e.text).toContain('https://x.in/order/abc?t=tok%20en');
    expect(e.text).toContain('Certificate COA-2026-AB12CD34');
  });
  it('escapes buyer-supplied text in the HTML', () => {
    expect(e.html).not.toContain('<b>');
    expect(e.html).toContain('Asha &lt;b&gt;');
  });
  it('shows a discount line only when there is one', () => {
    expect(e.text).not.toContain('Discount');
    expect(customerReceipt({ ...o, discountPaise: 5000 }, 't'.repeat(32), ctx).text).toContain(
      'Discount: −₹50',
    );
  });
});

describe('other emails', () => {
  it('notifies the artist', () => {
    const e = artistNewOrder(o, ctx);
    expect(e.to).toBe('artist@x.in');
    expect(e.subject).toContain('₹3,750');
  });
  it('announces shipping with or without tracking', () => {
    expect(shippedNotice(o, 't'.repeat(32), ctx).text).toContain('tracking number T123');
    expect(shippedNotice({ ...o, trackingNo: null }, 't'.repeat(32), ctx).text).toContain('will follow');
  });
  it('builds the order link without a double slash', () =>
    expect(orderLink('https://x.in//', o, 'a')).toBe('https://x.in/order/abc?t=a'));
});

describe('createResendSender', () => {
  it('posts the email and throws on failure', async () => {
    const f = vi.fn(async () => new Response('{}', { status: 200 }));
    await createResendSender(
      'key',
      'Art <a@x.in>',
      'r@x.in',
      f as never,
    )({ to: 'a@b.in', subject: 's', html: 'h', text: 't' });
    const [, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(JSON.parse(init.body as string)).toMatchObject({
      to: ['a@b.in'],
      reply_to: 'r@x.in',
      from: 'Art <a@x.in>',
    });
    const bad = vi.fn(async () => new Response('{}', { status: 422 }));
    await expect(
      createResendSender('k', 'f', 'r', bad as never)({ to: 'a', subject: 's', html: 'h', text: 't' }),
    ).rejects.toThrow('422');
  });
});
