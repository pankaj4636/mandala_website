import { describe, expect, it } from 'vitest';
import { canTransition, decidePayment, type OrderSnapshot } from '@/lib/order-state';
import type { PaymentEvent } from '@/lib/razorpay';

const order = (o: Partial<OrderSnapshot> = {}): OrderSnapshot => ({
  status: 'pending_payment',
  totalPaise: 5000,
  razorpayOrderId: 'order_1',
  razorpayPaymentId: null,
  ...o,
});
const paid = (o: Partial<Extract<PaymentEvent, { kind: 'paid' }>> = {}): PaymentEvent => ({
  kind: 'paid',
  razorpayOrderId: 'order_1',
  paymentId: 'pay_1',
  amountPaise: 5000,
  method: 'upi',
  ...o,
});

describe('canTransition', () => {
  it('follows the fulfilment path and blocks the rest', () => {
    expect(canTransition('pending_payment', 'paid')).toBe(true);
    expect(canTransition('paid', 'packed')).toBe(true);
    expect(canTransition('shipped', 'delivered')).toBe(true);
    expect(canTransition('shipped', 'cancelled')).toBe(false);
    expect(canTransition('pending_payment', 'shipped')).toBe(false);
    expect(canTransition('cancelled', 'paid')).toBe(false);
    expect(canTransition('refunded', 'refunded')).toBe(false);
  });
});

describe('decidePayment', () => {
  it('marks a matching payment paid', () => {
    expect(decidePayment(order(), paid())).toEqual({ action: 'mark_paid', paymentId: 'pay_1' });
  });
  it('is idempotent on a repeated webhook (NFR-SC-03)', () => {
    expect(decidePayment(order({ status: 'paid', razorpayPaymentId: 'pay_1' }), paid())).toEqual({
      action: 'noop',
      reason: 'already_processed',
    });
    expect(decidePayment(order({ status: 'shipped' }), paid())).toEqual({
      action: 'noop',
      reason: 'already_processed',
    });
  });
  it('refuses a mismatched amount instead of marking paid', () => {
    expect(decidePayment(order(), paid({ amountPaise: 4000 }))).toEqual({
      action: 'flag_mismatch',
      paymentId: 'pay_1',
      expectedPaise: 5000,
      gotPaise: 4000,
    });
  });
  it('flags a payment that lands on a cancelled order for refund', () => {
    expect(decidePayment(order({ status: 'cancelled' }), paid())).toEqual({
      action: 'flag_refund',
      paymentId: 'pay_1',
      reason: 'order_cancelled',
    });
  });
  it('flags a second, different payment on an already-paid order for refund', () => {
    expect(
      decidePayment(order({ status: 'paid', razorpayPaymentId: 'pay_1' }), paid({ paymentId: 'pay_2' })),
    ).toEqual({
      action: 'flag_refund',
      paymentId: 'pay_2',
      reason: 'duplicate_payment',
    });
    expect(decidePayment(order({ status: 'shipped', razorpayPaymentId: 'pay_1' }), paid()).action).toBe(
      'noop',
    );
  });
  it('ignores events for another Razorpay order or unknown kinds', () => {
    expect(decidePayment(order(), paid({ razorpayOrderId: 'order_X' })).action).toBe('noop');
    expect(decidePayment(order(), { kind: 'ignored', event: 'x' }).action).toBe('noop');
  });
  it('records failures only while pending and never undoes a paid order', () => {
    const failed: PaymentEvent = {
      kind: 'failed',
      razorpayOrderId: 'order_1',
      paymentId: 'pay_2',
      reason: 'Declined',
    };
    expect(decidePayment(order(), failed)).toEqual({
      action: 'record_failure',
      paymentId: 'pay_2',
      reason: 'Declined',
    });
    expect(decidePayment(order({ status: 'paid' }), failed)).toEqual({
      action: 'noop',
      reason: 'not_pending',
    });
  });
});
