import { describe, expect, it } from 'vitest';
import { reconcile, type OrderLite, type RzpPayment } from '@/lib/reconcile';

const pay = (o: Partial<RzpPayment> = {}): RzpPayment => ({
  id: 'pay_1',
  orderId: 'order_1',
  amountPaise: 100000,
  status: 'captured',
  refundedPaise: 0,
  ...o,
});
const ord = (o: Partial<OrderLite> = {}): OrderLite => ({
  id: 'o1',
  number: 'MA-2026-0001',
  status: 'paid',
  totalPaise: 100000,
  razorpayOrderId: 'order_1',
  razorpayPaymentId: 'pay_1',
  ...o,
});

describe('reconcile', () => {
  it('finds nothing when everything agrees', () => {
    expect(reconcile([pay()], [ord()], [ord()])).toEqual([]);
  });
  it('flags a captured payment with no order', () => {
    const r = reconcile([pay()], [], []);
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ kind: 'captured_no_order', razorpayPaymentId: 'pay_1' });
  });
  it('flags money taken for an order that is not paid', () => {
    expect(reconcile([pay()], [ord({ status: 'cancelled' })], [])[0]?.kind).toBe('order_not_paid');
    expect(reconcile([pay()], [ord({ status: 'pending_payment' })], [])[0]?.kind).toBe('order_not_paid');
  });
  it('flags an amount that differs', () => {
    const r = reconcile([pay({ amountPaise: 90000 })], [ord()], [])[0];
    expect(r).toMatchObject({
      kind: 'amount_mismatch',
      razorpayAmountPaise: 90000,
      orderAmountPaise: 100000,
    });
  });
  it('ignores failed and authorised-only payments', () => {
    expect(
      reconcile([pay({ status: 'failed' }), pay({ id: 'pay_2', status: 'authorized' })], [], []),
    ).toEqual([]);
  });
  it('accepts a refunded order whose payment shows as refunded', () => {
    expect(reconcile([pay({ status: 'refunded' })], [ord({ status: 'refunded' })], [])).toEqual([]);
  });
  it('flags a paid order whose payment Razorpay does not list', () => {
    const r = reconcile([], [], [ord()]);
    expect(r[0]).toMatchObject({ kind: 'paid_not_at_razorpay', orderId: 'o1' });
  });
  it('does not flag paid orders without a payment id or cancelled ones', () => {
    expect(reconcile([], [], [ord({ razorpayPaymentId: null }), ord({ status: 'cancelled' })])).toEqual([]);
  });
});
