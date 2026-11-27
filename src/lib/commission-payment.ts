/**
 * Razorpay payment links for commission advances and balances (FR-CM-06). The admin creates a link from the
 * request page and sends it on WhatsApp; the signed payment_link.paid webhook, never the browser, moves the
 * request to "Advance paid". The reference_id carries the commission ref and the kind, e.g. CM-0007-adv.
 */
import { verifyWebhookSignature } from './razorpay';

export type LinkKind = 'advance' | 'balance';

export interface LinkInput {
  ref: string;
  kind: LinkKind;
  amountPaise: number;
  name: string;
  email: string;
  phone: string;
  /** seconds since epoch when the link stops working */
  expireBy: number;
}

export function buildPaymentLink(i: LinkInput): Record<string, unknown> {
  if (!Number.isInteger(i.amountPaise) || i.amountPaise < 100)
    throw new RangeError('Razorpay needs at least ₹1');
  return {
    amount: i.amountPaise,
    currency: 'INR',
    accept_partial: false,
    reference_id: `${i.ref}-${i.kind === 'advance' ? 'adv' : 'bal'}`,
    description: `${i.kind === 'advance' ? 'Advance' : 'Balance'} for commission ${i.ref}`,
    customer: { name: i.name, email: i.email, contact: i.phone.startsWith('+') ? i.phone : `+91${i.phone}` },
    notify: { sms: false, email: false }, // the artist sends it herself on WhatsApp
    reminder_enable: false,
    expire_by: i.expireBy,
    notes: { commission_ref: i.ref, kind: i.kind },
  };
}

export async function createPaymentLink(
  keyId: string,
  keySecret: string,
  body: Record<string, unknown>,
  fetchFn: typeof fetch = fetch,
): Promise<{ id: string; shortUrl: string }> {
  const res = await fetchFn('https://api.razorpay.com/v1/payment_links', {
    method: 'POST',
    headers: { Authorization: `Basic ${btoa(`${keyId}:${keySecret}`)}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`Razorpay ${res.status}`);
  const r = (await res.json()) as { id?: unknown; short_url?: unknown };
  if (typeof r.id !== 'string' || typeof r.short_url !== 'string')
    throw new Error('Razorpay returned no link');
  return { id: r.id, shortUrl: r.short_url };
}

export interface PaidLink {
  ref: string;
  kind: LinkKind;
  linkId: string;
  amountPaise: number;
}

/** Reads a payment_link.paid event; anything else, or a reference we did not create, gives null. */
export function parsePaymentLinkPaid(body: unknown): PaidLink | null {
  const b = body as {
    event?: unknown;
    payload?: { payment_link?: { entity?: Record<string, unknown> } };
  } | null;
  if (b?.event !== 'payment_link.paid') return null;
  const e = b.payload?.payment_link?.entity;
  const reference = typeof e?.['reference_id'] === 'string' ? e['reference_id'] : '';
  const m = /^(CM-\d{4,})-(adv|bal)$/.exec(reference);
  const id = e?.['id'];
  const amount = e?.['amount_paid'] ?? e?.['amount'];
  if (!m || typeof id !== 'string' || typeof amount !== 'number' || !Number.isInteger(amount)) return null;
  return {
    ref: m[1] as string,
    kind: m[2] === 'adv' ? 'advance' : 'balance',
    linkId: id,
    amountPaise: amount,
  };
}

export interface CommissionPaymentRepo {
  /** moves new/quoted requests to advance_paid; true if something changed. Idempotent. */
  markAdvancePaid(ref: string, linkId: string): Promise<boolean>;
}

/** Returns a webhook answer when the event is a payment link, or null so the caller handles it as an order payment. */
export async function handleCommissionPayment(
  raw: string,
  signature: string | null,
  secret: string,
  repo: CommissionPaymentRepo,
): Promise<{ status: number; body: string } | null> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if ((parsed as { event?: unknown } | null)?.event !== 'payment_link.paid') return null;
  if (!(await verifyWebhookSignature(raw, signature, secret))) return { status: 401, body: 'bad signature' };
  const paid = parsePaymentLinkPaid(parsed);
  if (!paid) return { status: 200, body: 'ignored' };
  if (paid.kind === 'advance') await repo.markAdvancePaid(paid.ref, paid.linkId);
  return { status: 200, body: 'ok' };
}
