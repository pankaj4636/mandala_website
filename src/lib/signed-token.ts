/**
 * Signed, expiring tokens for links that must work without a login: one-click
 * unsubscribe and the email preference centre (FR-EM-07, NFR-PR-06, SRS §3).
 * Format: base64url(JSON payload) + "." + base64url(HMAC-SHA256). Web Crypto only,
 * so it runs on Cloudflare Workers and in Node.
 */

export interface TokenPayload {
  /** subject, e.g. an email_subscribers.id */
  sub: string;
  /** purpose, so an unsubscribe token can't be replayed as something else */
  purpose: 'unsubscribe' | 'preferences' | 'order';
  /** expiry, unix seconds */
  exp: number;
}

const enc = new TextEncoder();
const dec = new TextDecoder();

function b64url(bytes: Uint8Array): string {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromB64url(s: string): Uint8Array<ArrayBuffer> {
  const pad = s.length % 4 === 0 ? '' : '='.repeat(4 - (s.length % 4));
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/') + pad);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function key(secret: string): Promise<CryptoKey> {
  if (secret.length < 32) throw new Error('EMAIL_TOKEN_SECRET must be at least 32 characters');
  return crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, [
    'sign',
    'verify',
  ]);
}

export async function signToken(payload: TokenPayload, secret: string): Promise<string> {
  const body = b64url(enc.encode(JSON.stringify(payload)));
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', await key(secret), enc.encode(body)));
  return `${body}.${b64url(sig)}`;
}

export type VerifyResult =
  | { ok: true; payload: TokenPayload }
  | { ok: false; reason: 'malformed' | 'bad_signature' | 'expired' | 'wrong_purpose' };

export async function verifyToken(
  token: string,
  secret: string,
  purpose: TokenPayload['purpose'],
  nowSeconds = Math.floor(Date.now() / 1000),
): Promise<VerifyResult> {
  const [body, sig, extra] = token.split('.');
  if (!body || !sig || extra !== undefined) return { ok: false, reason: 'malformed' };

  let sigBytes: Uint8Array<ArrayBuffer>;
  try {
    sigBytes = fromB64url(sig);
  } catch {
    return { ok: false, reason: 'malformed' };
  }
  // crypto.subtle.verify compares in constant time
  const valid = await crypto.subtle.verify('HMAC', await key(secret), sigBytes, enc.encode(body));
  if (!valid) return { ok: false, reason: 'bad_signature' };

  let payload: TokenPayload;
  try {
    payload = JSON.parse(dec.decode(fromB64url(body))) as TokenPayload;
  } catch {
    return { ok: false, reason: 'malformed' };
  }
  if (payload.purpose !== purpose) return { ok: false, reason: 'wrong_purpose' };
  if (typeof payload.exp !== 'number' || payload.exp <= nowSeconds) return { ok: false, reason: 'expired' };
  return { ok: true, payload };
}
