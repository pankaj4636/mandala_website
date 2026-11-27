/**
 * Compares what Razorpay says was captured with what the orders table says was paid (NFR-RL-04). Pure, so every
 * kind of mismatch is tested. Nothing is fixed automatically: the findings go to the artist.
 */
export interface RzpPayment {
  id: string;
  orderId: string | null;
  amountPaise: number;
  status: string; // captured, authorized, failed, refunded ...
  refundedPaise: number;
}

export interface OrderLite {
  id: string;
  number: string;
  status: string;
  totalPaise: number;
  razorpayOrderId: string | null;
  razorpayPaymentId: string | null;
}

export type MismatchKind =
  'captured_no_order' | 'order_not_paid' | 'amount_mismatch' | 'paid_not_at_razorpay';

export interface Mismatch {
  kind: MismatchKind;
  razorpayPaymentId: string | null;
  razorpayOrderId: string | null;
  orderId: string | null;
  razorpayAmountPaise: number | null;
  orderAmountPaise: number | null;
  detail: string;
}

const PAID = new Set(['paid', 'packed', 'shipped', 'delivered']);
const money = (p: number) => `₹${(p / 100).toFixed(2)}`;

/**
 * @param payments Razorpay payments in the window
 * @param ordersByRzpOrder orders whose razorpay_order_id appears in those payments
 * @param paidOrdersInWindow orders marked paid in the window (to find payments Razorpay does not know)
 */
export function reconcile(
  payments: readonly RzpPayment[],
  ordersByRzpOrder: readonly OrderLite[],
  paidOrdersInWindow: readonly OrderLite[],
): Mismatch[] {
  const out: Mismatch[] = [];
  const byRzp = new Map(ordersByRzpOrder.map((o) => [o.razorpayOrderId, o]));
  const seenPayments = new Set(payments.map((p) => p.id));

  for (const p of payments) {
    if (p.status !== 'captured' && p.status !== 'refunded') continue; // failed and authorised-only payments are not money in
    const o = p.orderId ? byRzp.get(p.orderId) : undefined;
    if (!o) {
      out.push({
        kind: 'captured_no_order',
        razorpayPaymentId: p.id,
        razorpayOrderId: p.orderId,
        orderId: null,
        razorpayAmountPaise: p.amountPaise,
        orderAmountPaise: null,
        detail: `Razorpay captured ${money(p.amountPaise)} (${p.id}) but no order matches it.`,
      });
      continue;
    }
    if (!PAID.has(o.status) && o.status !== 'refunded') {
      out.push({
        kind: 'order_not_paid',
        razorpayPaymentId: p.id,
        razorpayOrderId: p.orderId,
        orderId: o.id,
        razorpayAmountPaise: p.amountPaise,
        orderAmountPaise: o.totalPaise,
        detail: `${money(p.amountPaise)} was captured for order ${o.number}, which is still "${o.status}". Refund it or mark the order paid.`,
      });
    } else if (p.amountPaise !== o.totalPaise) {
      out.push({
        kind: 'amount_mismatch',
        razorpayPaymentId: p.id,
        razorpayOrderId: p.orderId,
        orderId: o.id,
        razorpayAmountPaise: p.amountPaise,
        orderAmountPaise: o.totalPaise,
        detail: `Order ${o.number} is ${money(o.totalPaise)} but Razorpay captured ${money(p.amountPaise)}.`,
      });
    }
  }

  for (const o of paidOrdersInWindow) {
    if (!PAID.has(o.status)) continue;
    if (o.razorpayPaymentId && !seenPayments.has(o.razorpayPaymentId)) {
      out.push({
        kind: 'paid_not_at_razorpay',
        razorpayPaymentId: o.razorpayPaymentId,
        razorpayOrderId: o.razorpayOrderId,
        orderId: o.id,
        razorpayAmountPaise: null,
        orderAmountPaise: o.totalPaise,
        detail: `Order ${o.number} is marked paid with ${o.razorpayPaymentId}, but Razorpay did not list that payment.`,
      });
    }
  }
  return out;
}
