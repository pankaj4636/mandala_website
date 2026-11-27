import { createHmac } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import { handleWebhook, type PaymentRepo } from '@/lib/payment-service';

const SECRET = 'whsec';
const sign = (b: string) => createHmac('sha256', SECRET).update(b).digest('hex');
const body = (event: string, e: Record<string, unknown> = {}) =>
  JSON.stringify({
    event,
    payload: { payment: { entity: { id: 'pay_1', order_id: 'order_1', amount: 5000, method: 'upi', ...e } } },
  });

function repo(
  over: Partial<PaymentRepo> = {},
  order: Awaited<ReturnType<PaymentRepo['findOrderByRazorpayId']>> = {
    id: 'o1',
    status: 'pending_payment',
    totalPaise: 5000,
    razorpayOrderId: 'order_1',
    razorpayPaymentId: null,
  },
): PaymentRepo {
  return {
    findOrderByRazorpayId: vi.fn(async () => order),
    markPaid: vi.fn(async () => 'paid'),
    recordFailure: vi.fn(async () => undefined),
    flagForReview: vi.fn(async () => undefined),
    onPaid: vi.fn(async () => undefined),
    ...over,
  };
}
const call = (r: PaymentRepo, b: string, sig: string | null = sign(b)) =>
  handleWebhook(b, sig, { repo: r, webhookSecret: SECRET });

describe('handleWebhook', () => {
  it('rejects a bad or missing signature without touching the database', async () => {
    const r = repo();
    expect((await call(r, body('payment.captured'), 'deadbeef')).status).toBe(401);
    expect((await call(r, body('payment.captured'), null)).status).toBe(401);
    expect(r.findOrderByRazorpayId).not.toHaveBeenCalled();
  });
  it('rejects a signed body that is not JSON', async () => {
    expect((await call(repo(), 'not json')).status).toBe(400);
  });
  it('marks a captured payment paid, then runs post-payment steps', async () => {
    const r = repo();
    expect(await call(r, body('payment.captured'))).toEqual({ status: 200, body: 'paid' });
    expect(r.markPaid).toHaveBeenCalledWith('o1', 'pay_1', 'upi');
    expect(r.onPaid).toHaveBeenCalledWith('o1');
  });
  it('still answers 200 if the email step throws', async () => {
    const r = repo({
      onPaid: vi.fn(async () => {
        throw new Error('resend down');
      }),
    });
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    expect((await call(r, body('payment.captured'))).status).toBe(200);
  });
  it('does not run post-payment steps for a repeat delivery', async () => {
    const r = repo({ markPaid: vi.fn(async () => 'already_paid') });
    expect(await call(r, body('payment.captured'))).toEqual({ status: 200, body: 'already_paid' });
    expect(r.onPaid).not.toHaveBeenCalled();
  });
  it('does nothing for an order already paid', async () => {
    const r = repo(
      {},
      { id: 'o1', status: 'paid', totalPaise: 5000, razorpayOrderId: 'order_1', razorpayPaymentId: 'pay_1' },
    );
    expect((await call(r, body('payment.captured'))).body).toBe('already_processed');
    expect(r.markPaid).not.toHaveBeenCalled();
  });
  it('flags an amount mismatch and a payment on a cancelled order', async () => {
    const mismatch = repo();
    await call(mismatch, body('payment.captured', { amount: 100 }));
    expect(mismatch.flagForReview).toHaveBeenCalledWith('o1', 'amount_mismatch', {
      paymentId: 'pay_1',
      expectedPaise: 5000,
      gotPaise: 100,
    });
    expect(mismatch.markPaid).not.toHaveBeenCalled();
    const cancelled = repo(
      {},
      {
        id: 'o1',
        status: 'cancelled',
        totalPaise: 5000,
        razorpayOrderId: 'order_1',
        razorpayPaymentId: null,
      },
    );
    await call(cancelled, body('payment.captured'));
    expect(cancelled.flagForReview).toHaveBeenCalledWith('o1', 'refund_due', { paymentId: 'pay_1' });
  });
  it('records failures, ignores other events and unknown orders', async () => {
    const r = repo();
    await call(r, body('payment.failed', { error_description: 'Declined' }));
    expect(r.recordFailure).toHaveBeenCalledWith('o1', 'pay_1', 'Declined');
    expect((await call(r, body('refund.created'))).body).toBe('ignored');
    expect((await call(repo({}, null), body('payment.captured'))).body).toBe('unknown order');
  });
});
