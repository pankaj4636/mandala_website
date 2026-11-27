/**
 * Razorpay helpers (FR-CO-07..10, NFR-SC-04). Runs on Workers: Web Crypto only, no Node SDK.
 * The browser's success callback is never trusted on its own; an order is paid only after the
 * checkout signature verifies and the signed webhook confirms (the webhook is the source of truth).
 */
import { assertPaise, type Paise } from './money';

const enc = new TextEncoder();

async function hmacHex(secret: string, message: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(message)));
  return Array.from(sig, (b) => b.toString(16).padStart(2, '0')).join('');
}

/** Constant-time string comparison, so a wrong signature leaks nothing through timing. */
export function safeEqual(a: string, b: string): boolean {
  const x = enc.encode(a);
  const y = enc.encode(b);
  let diff = x.length ^ y.length;
  const n = Math.max(x.length, y.length);
  for (let i = 0; i < n; i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diff === 0;
}

/** Checkout callback: HMAC_SHA256(razorpay_order_id|razorpay_payment_id, key_secret). */
export async function verifyPaymentSignature(
  p: { orderId: string; paymentId: string; signature: string },
  keySecret: string,
): Promise<boolean> {
  if (!p.orderId || !p.paymentId || !p.signature || !keySecret) return false;
  return safeEqual(await hmacHex(keySecret, `${p.orderId}|${p.paymentId}`), p.signature.toLowerCase());
}

/** Webhook: HMAC_SHA256(raw request body, webhook secret) in the X-Razorpay-Signature header. */
export async function verifyWebhookSignature(
  rawBody: string,
  signature: string | null,
  webhookSecret: string,
): Promise<boolean> {
  if (!signature || !webhookSecret) return false;
  return safeEqual(await hmacHex(webhookSecret, rawBody), signature.toLowerCase());
}

export interface RazorpayOrderRequest {
  amount: Paise;
  currency: 'INR';
  receipt: string;
  notes: Record<string, string>;
}

/** Body for POST /v1/orders. Amount is the server-computed total in paise (NFR-SC-02). */
export function buildRazorpayOrder(
  totalPaise: Paise,
  orderNumber: string,
  orderId: string,
): RazorpayOrderRequest {
  assertPaise(totalPaise, 'order total');
  if (totalPaise < 100) throw new RangeError('Razorpay needs at least ₹1');
  return {
    amount: totalPaise,
    currency: 'INR',
    receipt: orderNumber,
    notes: { order_id: orderId, order_number: orderNumber },
  };
}

export type PaymentEvent =
  | { kind: 'paid'; razorpayOrderId: string; paymentId: string; amountPaise: Paise; method: string | null }
  | { kind: 'failed'; razorpayOrderId: string; paymentId: string; reason: string | null }
  | { kind: 'ignored'; event: string };

/** Reduces a webhook payload to what we act on. Unknown or malformed events are ignored, not errors. */
export function parseWebhookEvent(body: unknown): PaymentEvent {
  const b = body as { event?: unknown; payload?: { payment?: { entity?: Record<string, unknown> } } } | null;
  const event = typeof b?.event === 'string' ? b.event : '';
  const e = b?.payload?.payment?.entity;
  const orderId = typeof e?.['order_id'] === 'string' ? e['order_id'] : null;
  const paymentId = typeof e?.['id'] === 'string' ? e['id'] : null;
  if (!orderId || !paymentId) return { kind: 'ignored', event };
  if (event === 'payment.captured' || event === 'order.paid') {
    const amount = e?.['amount'];
    if (typeof amount !== 'number' || !Number.isInteger(amount)) return { kind: 'ignored', event };
    return {
      kind: 'paid',
      razorpayOrderId: orderId,
      paymentId,
      amountPaise: amount,
      method: typeof e?.['method'] === 'string' ? e['method'] : null,
    };
  }
  if (event === 'payment.failed') {
    return {
      kind: 'failed',
      razorpayOrderId: orderId,
      paymentId,
      reason: typeof e?.['error_description'] === 'string' ? e['error_description'] : null,
    };
  }
  return { kind: 'ignored', event };
}
