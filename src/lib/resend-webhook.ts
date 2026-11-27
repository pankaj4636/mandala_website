/**
 * Resend delivery events (FR-EM-02, NFR-PR-06). Resend signs webhooks with Svix: HMAC-SHA256 over
 * "id.timestamp.body" using the base64 secret after "whsec_". A bounce or spam complaint stops all marketing
 * mail to that address, which protects the sending domain's reputation.
 */
import { safeEqual } from './razorpay';

const enc = new TextEncoder();
const TOLERANCE_SECONDS = 300;

const toBase64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));
const fromBase64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

export async function verifySvix(
  secret: string,
  headers: { id: string | null; timestamp: string | null; signature: string | null },
  body: string,
  nowSeconds = Math.floor(Date.now() / 1000),
): Promise<boolean> {
  const { id, timestamp, signature } = headers;
  if (!id || !timestamp || !signature || !secret.startsWith('whsec_')) return false;
  const ts = Number(timestamp);
  if (!Number.isFinite(ts) || Math.abs(nowSeconds - ts) > TOLERANCE_SECONDS) return false; // replay guard
  let key: CryptoKey;
  try {
    key = await crypto.subtle.importKey(
      'raw',
      fromBase64(secret.slice(6)),
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['sign'],
    );
  } catch {
    return false;
  }
  const expected = toBase64(
    new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(`${id}.${timestamp}.${body}`))),
  );
  // the header can carry several space-separated "v1,<sig>" entries (key rotation)
  return signature.split(' ').some((part) => {
    const [version, sig] = part.split(',');
    return version === 'v1' && sig !== undefined && safeEqual(sig, expected);
  });
}

export type MailEvent =
  | { kind: 'suppress'; email: string; reason: 'bounce' | 'complaint'; messageId: string | null }
  | { kind: 'track'; messageId: string; event: 'delivered' | 'opened' | 'clicked' }
  | { kind: 'ignore' };

/**
 * Hard bounces and complaints suppress the address (a temporary delay or soft bounce must not).
 * Delivered, opened and clicked events are tracked against the send by Resend's message id (FR-EM-09).
 */
export function parseMailEvent(body: unknown): MailEvent {
  if (typeof body !== 'object' || body === null) return { kind: 'ignore' };
  const b = body as {
    type?: unknown;
    data?: { to?: unknown; email_id?: unknown; bounce?: { type?: unknown } };
  };
  const to =
    Array.isArray(b.data?.to) && typeof b.data.to[0] === 'string' ? b.data.to[0].trim().toLowerCase() : null;
  const messageId = typeof b.data?.email_id === 'string' ? b.data.email_id : null;
  if (!to) return { kind: 'ignore' };
  if (b.type === 'email.complained') return { kind: 'suppress', email: to, reason: 'complaint', messageId };
  if (b.type === 'email.bounced') {
    const t = typeof b.data?.bounce?.type === 'string' ? b.data.bounce.type.toLowerCase() : 'permanent';
    return t === 'transient'
      ? { kind: 'ignore' }
      : { kind: 'suppress', email: to, reason: 'bounce', messageId };
  }
  const tracked = {
    'email.delivered': 'delivered',
    'email.opened': 'opened',
    'email.clicked': 'clicked',
  } as const;
  const event = typeof b.type === 'string' ? tracked[b.type as keyof typeof tracked] : undefined;
  if (event && messageId) return { kind: 'track', messageId, event };
  return { kind: 'ignore' };
}
