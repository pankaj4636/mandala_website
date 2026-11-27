/**
 * Razorpay webhook handling (FR-CO-08..10, NFR-SC-03, NFR-SC-04). The signature is verified on the
 * raw body first; then the order is loaded and decidePayment() chooses what to do. Always answers
 * 200 for a valid, understood event so Razorpay does not retry forever; a bad signature is 401.
 */
import { decidePayment, type OrderSnapshot } from './order-state';
import type { Paise } from './money';
import { parseWebhookEvent, verifyWebhookSignature } from './razorpay';

export interface PaymentRepo {
  findOrderByRazorpayId(razorpayOrderId: string): Promise<(OrderSnapshot & { id: string }) | null>;
  /** runs mark_order_paid; returns its result string */
  markPaid(orderId: string, paymentId: string, method: string | null): Promise<string>;
  recordFailure(orderId: string, paymentId: string, reason: string | null): Promise<void>;
  /** money received that needs a human: refund due or amount mismatch */
  flagForReview(
    orderId: string,
    kind: 'refund_due' | 'amount_mismatch',
    detail: { paymentId: string; expectedPaise?: Paise; gotPaise?: Paise },
  ): Promise<void>;
  /** emails and the like, after a successful mark; failures here must not fail the webhook */
  onPaid(orderId: string): Promise<void>;
}

export type WebhookResult = { status: 200 | 400 | 401; body: string };

export async function handleWebhook(
  rawBody: string,
  signature: string | null,
  deps: { repo: PaymentRepo; webhookSecret: string },
): Promise<WebhookResult> {
  if (!(await verifyWebhookSignature(rawBody, signature, deps.webhookSecret)))
    return { status: 401, body: 'bad signature' };
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawBody);
  } catch {
    return { status: 400, body: 'bad json' };
  }
  const event = parseWebhookEvent(parsed);
  if (event.kind === 'ignored') return { status: 200, body: 'ignored' };

  const order = await deps.repo.findOrderByRazorpayId(event.razorpayOrderId);
  if (!order) return { status: 200, body: 'unknown order' };

  const d = decidePayment(order, event);
  switch (d.action) {
    case 'mark_paid': {
      const r = await deps.repo.markPaid(order.id, d.paymentId, event.kind === 'paid' ? event.method : null);
      if (r === 'paid') {
        try {
          await deps.repo.onPaid(order.id);
        } catch (err) {
          console.error('post-payment step failed', err instanceof Error ? err.message : err);
        }
      }
      return { status: 200, body: r };
    }
    case 'record_failure':
      await deps.repo.recordFailure(order.id, d.paymentId, d.reason);
      return { status: 200, body: 'failure recorded' };
    case 'flag_refund':
      await deps.repo.flagForReview(order.id, 'refund_due', { paymentId: d.paymentId });
      return { status: 200, body: 'flagged for refund' };
    case 'flag_mismatch':
      await deps.repo.flagForReview(order.id, 'amount_mismatch', {
        paymentId: d.paymentId,
        expectedPaise: d.expectedPaise,
        gotPaise: d.gotPaise,
      });
      return { status: 200, body: 'flagged mismatch' };
    case 'noop':
      return { status: 200, body: d.reason };
  }
}
