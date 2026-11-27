/** Nightly job: fetch Razorpay payments for the last 2 days, compare with orders, record mismatches (NFR-RL-04). */
import { reconcile, type Mismatch, type OrderLite, type RzpPayment } from './reconcile';

export interface ReconcileDeps {
  /** all payments created in [fromSec, toSec], following Razorpay's paging */
  fetchPayments(fromSec: number, toSec: number): Promise<RzpPayment[]>;
  ordersByRazorpayOrderIds(ids: string[]): Promise<OrderLite[]>;
  /** orders paid in [since, until], so one paid in the last 30 minutes is not judged against an incomplete payment list */
  paidOrdersSince(since: Date, until: Date): Promise<OrderLite[]>;
  /** new findings only; ones already on file are left alone */
  saveMismatches(m: Mismatch[]): Promise<number>;
}

export async function runReconciliation(
  deps: ReconcileDeps,
  now = new Date(),
  windowHours = 48,
): Promise<{ payments: number; found: number; added: number }> {
  const to = Math.floor(now.getTime() / 1000);
  // leave the newest 30 minutes out: a payment in flight is not a mismatch yet
  const toSettled = to - 30 * 60;
  const from = to - windowHours * 3600;
  const payments = await deps.fetchPayments(from, toSettled);
  const rzpOrders = [...new Set(payments.map((p) => p.orderId).filter((x): x is string => !!x))];
  const [orders, paid] = await Promise.all([
    rzpOrders.length ? deps.ordersByRazorpayOrderIds(rzpOrders) : Promise.resolve([]),
    deps.paidOrdersSince(new Date(from * 1000), new Date(toSettled * 1000)),
  ]);
  const found = reconcile(payments, orders, paid);
  const added = found.length ? await deps.saveMismatches(found) : 0;
  return { payments: payments.length, found: found.length, added };
}

/** Razorpay GET /v1/payments, 100 at a time. */
export async function fetchRazorpayPayments(
  keyId: string,
  keySecret: string,
  fromSec: number,
  toSec: number,
  fetchFn: typeof fetch = fetch,
  maxPages = 20,
): Promise<RzpPayment[]> {
  const auth = `Basic ${btoa(`${keyId}:${keySecret}`)}`;
  const out: RzpPayment[] = [];
  for (let page = 0; page < maxPages; page++) {
    const url = `https://api.razorpay.com/v1/payments?from=${fromSec}&to=${toSec}&count=100&skip=${page * 100}`;
    const res = await fetchFn(url, { headers: { Authorization: auth } });
    if (!res.ok) throw new Error(`Razorpay ${res.status}`);
    const body = (await res.json()) as { items?: Record<string, unknown>[] };
    const items = body.items ?? [];
    for (const i of items) {
      if (typeof i['id'] !== 'string' || typeof i['amount'] !== 'number') continue;
      out.push({
        id: i['id'],
        orderId: typeof i['order_id'] === 'string' ? i['order_id'] : null,
        amountPaise: i['amount'],
        status: typeof i['status'] === 'string' ? i['status'] : 'unknown',
        refundedPaise: typeof i['amount_refunded'] === 'number' ? i['amount_refunded'] : 0,
      });
    }
    if (items.length < 100) return out;
  }
  throw new Error('Razorpay returned more payments than the reconciliation page limit');
}
