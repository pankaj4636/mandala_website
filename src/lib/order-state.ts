/**
 * Order state machine and payment-event decisions (FR-CO-08..10, NFR-SC-03, FR-AD-06).
 * Pure: the webhook handler loads the order, asks decidePayment(), then performs the returned action.
 */
import type { Paise } from './money';
import type { PaymentEvent } from './razorpay';

export type OrderStatus =
  'pending_payment' | 'paid' | 'packed' | 'shipped' | 'delivered' | 'cancelled' | 'refunded';

const NEXT: Record<OrderStatus, readonly OrderStatus[]> = {
  pending_payment: ['paid', 'cancelled'],
  paid: ['packed', 'cancelled', 'refunded'],
  packed: ['shipped', 'cancelled', 'refunded'],
  shipped: ['delivered', 'refunded'],
  delivered: ['refunded'],
  cancelled: [],
  refunded: [],
};

export const canTransition = (from: OrderStatus, to: OrderStatus): boolean => NEXT[from].includes(to);

export interface OrderSnapshot {
  status: OrderStatus;
  totalPaise: Paise;
  razorpayOrderId: string | null;
  razorpayPaymentId: string | null;
}

export type PaymentDecision =
  /** mark paid, store the payment id, settle the offer use, drop reservations, send emails */
  | { action: 'mark_paid'; paymentId: string }
  /** repeat delivery of the same event: do nothing, answer 200 */
  | { action: 'noop'; reason: 'already_processed' | 'ignored' | 'not_pending' }
  /** money arrived for an order we had cancelled or expired: needs a manual refund */
  | { action: 'flag_refund'; paymentId: string; reason: 'order_cancelled' | 'duplicate_payment' }
  /** amount does not match: never mark paid; alert the artist */
  | { action: 'flag_mismatch'; paymentId: string; expectedPaise: Paise; gotPaise: Paise }
  | { action: 'record_failure'; paymentId: string; reason: string | null };

export function decidePayment(order: OrderSnapshot, event: PaymentEvent): PaymentDecision {
  if (event.kind === 'ignored') return { action: 'noop', reason: 'ignored' };
  if (order.razorpayOrderId !== event.razorpayOrderId) return { action: 'noop', reason: 'ignored' };

  if (event.kind === 'failed') {
    // a failed attempt never undoes a paid order; the customer can retry on the same order
    return order.status === 'pending_payment'
      ? { action: 'record_failure', paymentId: event.paymentId, reason: event.reason }
      : { action: 'noop', reason: 'not_pending' };
  }

  if (order.razorpayPaymentId === event.paymentId && order.status !== 'pending_payment') {
    return { action: 'noop', reason: 'already_processed' };
  }
  // a second, different payment captured on an order that is already paid: the customer paid twice
  if (order.status !== 'pending_payment' && order.razorpayPaymentId !== null)
    return { action: 'flag_refund', paymentId: event.paymentId, reason: 'duplicate_payment' };
  if (order.status === 'cancelled')
    return { action: 'flag_refund', paymentId: event.paymentId, reason: 'order_cancelled' };
  if (order.status !== 'pending_payment') return { action: 'noop', reason: 'already_processed' };
  if (event.amountPaise !== order.totalPaise) {
    return {
      action: 'flag_mismatch',
      paymentId: event.paymentId,
      expectedPaise: order.totalPaise,
      gotPaise: event.amountPaise,
    };
  }
  return { action: 'mark_paid', paymentId: event.paymentId };
}
