/** Admin order handling (FR-AD-04, FR-AD-10). Pure rules; the API route does the database work and the emails. */
import { canTransition, type OrderStatus } from './order-state';

export const ORDER_STATUSES: readonly OrderStatus[] = [
  'pending_payment',
  'paid',
  'packed',
  'shipped',
  'delivered',
  'cancelled',
  'refunded',
];

export interface StatusChange {
  to: OrderStatus;
  courier?: unknown;
  trackingNo?: unknown;
}

export type StatusPlan =
  | { ok: true; patch: Record<string, string | null>; sendShippedEmail: boolean }
  | { ok: false; error: string };

const clean = (v: unknown, max: number): string => (typeof v === 'string' ? v.trim().slice(0, max) : '');

/** Decides what an admin status change does. Moving to 'paid' by hand is not allowed: only a verified payment does that. */
export function planStatusChange(from: OrderStatus, change: StatusChange, now = new Date()): StatusPlan {
  const { to } = change;
  if (!ORDER_STATUSES.includes(to)) return { ok: false, error: 'Unknown status.' };
  if (to === 'paid')
    return { ok: false, error: 'An order becomes paid only when the payment is confirmed by Razorpay.' };
  if (!canTransition(from, to))
    return {
      ok: false,
      error: `An order that is ${from.replace('_', ' ')} cannot become ${to.replace('_', ' ')}.`,
    };
  const stamp = now.toISOString();
  const patch: Record<string, string | null> = { status: to };
  if (to === 'shipped') {
    const courier = clean(change.courier, 60);
    const trackingNo = clean(change.trackingNo, 60);
    if (!courier || !trackingNo)
      return {
        ok: false,
        error: 'Enter the courier and the tracking number before marking an order shipped.',
      };
    patch['courier'] = courier;
    patch['tracking_no'] = trackingNo;
    patch['shipped_at'] = stamp;
  }
  if (to === 'delivered') patch['delivered_at'] = stamp;
  if (to === 'cancelled') patch['cancelled_at'] = stamp;
  if (to === 'refunded') patch['refunded_at'] = stamp;
  return { ok: true, patch, sendShippedEmail: to === 'shipped' };
}

export function nextStatuses(from: OrderStatus): OrderStatus[] {
  return ORDER_STATUSES.filter((s) => s !== 'paid' && canTransition(from, s));
}

export interface CsvOrder {
  number: string;
  createdAt: string;
  status: string;
  buyerName: string;
  email: string;
  phone: string;
  totalPaise: number;
  shippingPaise: number;
  discountPaise: number;
  city: string;
  state: string;
  courier: string | null;
  trackingNo: string | null;
}

/** Spreadsheet programs run text starting with = + - @ as formulas, so those cells are prefixed with an apostrophe. */
export function csvCell(v: string | number | null): string {
  let s = v === null ? '' : String(v);
  if (/^[=+\-@\t\r]/.test(s) && typeof v === 'string') s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function ordersCsv(rows: readonly CsvOrder[]): string {
  const head = [
    'Order',
    'Date',
    'Status',
    'Name',
    'Email',
    'Phone',
    'Total (INR)',
    'Shipping (INR)',
    'Discount (INR)',
    'City',
    'State',
    'Courier',
    'Tracking',
  ];
  const inr = (p: number) => (p / 100).toFixed(2);
  const lines = rows.map((r) =>
    [
      r.number,
      r.createdAt.slice(0, 10),
      r.status,
      r.buyerName,
      r.email,
      r.phone,
      inr(r.totalPaise),
      inr(r.shippingPaise),
      inr(r.discountPaise),
      r.city,
      r.state,
      r.courier,
      r.trackingNo,
    ]
      .map(csvCell)
      .join(','),
  );
  return [head.join(','), ...lines].join('\r\n') + '\r\n';
}
