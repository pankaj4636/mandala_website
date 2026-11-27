import { describe, expect, it } from 'vitest';
import { signToken, verifyToken } from '@/lib/signed-token';

const secret = 'x'.repeat(40);
const now = 1_800_000_000;

describe('signed tokens', () => {
  it('round-trips a valid token', async () => {
    const t = await signToken({ sub: 'sub-1', purpose: 'unsubscribe', exp: now + 60 }, secret);
    expect(await verifyToken(t, secret, 'unsubscribe', now)).toEqual({
      ok: true,
      payload: { sub: 'sub-1', purpose: 'unsubscribe', exp: now + 60 },
    });
  });

  it('rejects tampering, wrong secret, wrong purpose and expiry', async () => {
    const t = await signToken({ sub: 'sub-1', purpose: 'unsubscribe', exp: now + 60 }, secret);
    const [body, sig] = t.split('.');
    const forged = `${btoa(JSON.stringify({ sub: 'other', purpose: 'unsubscribe', exp: now + 60 }))}.${sig}`;
    expect(await verifyToken(forged, secret, 'unsubscribe', now)).toMatchObject({ reason: 'bad_signature' });
    expect(await verifyToken(t, 'y'.repeat(40), 'unsubscribe', now)).toMatchObject({
      reason: 'bad_signature',
    });
    expect(await verifyToken(t, secret, 'preferences', now)).toMatchObject({ reason: 'wrong_purpose' });
    expect(await verifyToken(t, secret, 'unsubscribe', now + 61)).toMatchObject({ reason: 'expired' });
    expect(await verifyToken(`${body}`, secret, 'unsubscribe', now)).toMatchObject({ reason: 'malformed' });
    expect(await verifyToken(`${body}.${sig}.x`, secret, 'unsubscribe', now)).toMatchObject({
      reason: 'malformed',
    });
    expect(await verifyToken(`${body}.!!!`, secret, 'unsubscribe', now)).toMatchObject({
      reason: 'malformed',
    });
  });

  it('rejects a signed body that is not JSON', async () => {
    // sign arbitrary bytes by hand using the same key
    const k = await crypto.subtle.importKey(
      'raw',
      new TextEncoder().encode(secret),
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['sign'],
    );
    const body = 'bm90LWpzb24'; // "not-json"
    const sig = new Uint8Array(await crypto.subtle.sign('HMAC', k, new TextEncoder().encode(body)));
    const sigB64 = btoa(String.fromCharCode(...sig))
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '');
    expect(await verifyToken(`${body}.${sigB64}`, secret, 'unsubscribe', now)).toMatchObject({
      reason: 'malformed',
    });
  });

  it('refuses a short secret', async () => {
    await expect(signToken({ sub: 's', purpose: 'order', exp: now }, 'short')).rejects.toThrow(/32/);
  });
});
