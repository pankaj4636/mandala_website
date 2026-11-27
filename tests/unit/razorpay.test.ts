import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  buildRazorpayOrder,
  parseWebhookEvent,
  safeEqual,
  verifyPaymentSignature,
  verifyWebhookSignature,
} from '@/lib/razorpay';

const hmac = (secret: string, msg: string) => createHmac('sha256', secret).update(msg).digest('hex');

describe('verifyPaymentSignature', () => {
  const p = { orderId: 'order_A', paymentId: 'pay_B' };
  it('accepts a correct signature (any case)', async () => {
    const signature = hmac('sek', 'order_A|pay_B');
    expect(await verifyPaymentSignature({ ...p, signature }, 'sek')).toBe(true);
    expect(await verifyPaymentSignature({ ...p, signature: signature.toUpperCase() }, 'sek')).toBe(true);
  });
  it('rejects wrong secret, tampered ids and empty values', async () => {
    const signature = hmac('sek', 'order_A|pay_B');
    expect(await verifyPaymentSignature({ ...p, signature }, 'other')).toBe(false);
    expect(await verifyPaymentSignature({ orderId: 'order_X', paymentId: 'pay_B', signature }, 'sek')).toBe(
      false,
    );
    expect(await verifyPaymentSignature({ ...p, signature: '' }, 'sek')).toBe(false);
    expect(await verifyPaymentSignature({ ...p, signature }, '')).toBe(false);
  });
});

describe('verifyWebhookSignature', () => {
  const body = '{"event":"payment.captured"}';
  it('verifies the raw body', async () => {
    expect(await verifyWebhookSignature(body, hmac('wh', body), 'wh')).toBe(true);
    expect(await verifyWebhookSignature(body + ' ', hmac('wh', body), 'wh')).toBe(false);
    expect(await verifyWebhookSignature(body, null, 'wh')).toBe(false);
    expect(await verifyWebhookSignature(body, hmac('wh', body), '')).toBe(false);
  });
});

describe('safeEqual', () => {
  it('compares strings including different lengths', () => {
    expect(safeEqual('abc', 'abc')).toBe(true);
    expect(safeEqual('abc', 'abd')).toBe(false);
    expect(safeEqual('abc', 'abcd')).toBe(false);
    expect(safeEqual('', '')).toBe(true);
  });
});

describe('buildRazorpayOrder', () => {
  it('uses integer paise and carries the order reference', () => {
    expect(buildRazorpayOrder(320000, 'MA-2026-0001', 'uuid-1')).toEqual({
      amount: 320000,
      currency: 'INR',
      receipt: 'MA-2026-0001',
      notes: { order_id: 'uuid-1', order_number: 'MA-2026-0001' },
    });
  });
  it('rejects non-integer or tiny amounts', () => {
    expect(() => buildRazorpayOrder(12.5, 'n', 'i')).toThrow();
    expect(() => buildRazorpayOrder(50, 'n', 'i')).toThrow(/₹1/);
  });
});

describe('parseWebhookEvent', () => {
  const ev = (event: string, entity: Record<string, unknown>) => ({
    event,
    payload: { payment: { entity } },
  });
  it('reads captured payments', () => {
    expect(
      parseWebhookEvent(
        ev('payment.captured', { id: 'pay_1', order_id: 'order_1', amount: 5000, method: 'upi' }),
      ),
    ).toEqual({
      kind: 'paid',
      razorpayOrderId: 'order_1',
      paymentId: 'pay_1',
      amountPaise: 5000,
      method: 'upi',
    });
  });
  it('reads failures', () => {
    expect(
      parseWebhookEvent(
        ev('payment.failed', { id: 'pay_1', order_id: 'order_1', error_description: 'Declined' }),
      ),
    ).toEqual({
      kind: 'failed',
      razorpayOrderId: 'order_1',
      paymentId: 'pay_1',
      reason: 'Declined',
    });
  });
  it('ignores unknown events and malformed payloads', () => {
    expect(parseWebhookEvent(ev('refund.created', { id: 'p', order_id: 'o' })).kind).toBe('ignored');
    expect(parseWebhookEvent(ev('payment.captured', { id: 'p', order_id: 'o', amount: 12.5 })).kind).toBe(
      'ignored',
    );
    expect(parseWebhookEvent(ev('payment.captured', { id: 'p' })).kind).toBe('ignored');
    expect(parseWebhookEvent(null).kind).toBe('ignored');
  });
});
