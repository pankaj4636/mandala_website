import { describe, expect, it } from 'vitest';
import { parseMailEvent, verifySvix } from '@/lib/resend-webhook';

const raw = new Uint8Array(24).map((_, i) => i + 1);
const secret = `whsec_${btoa(String.fromCharCode(...raw))}`;
async function sign(id: string, ts: string, body: string) {
  const key = await crypto.subtle.importKey('raw', raw, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = new Uint8Array(
    await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`${id}.${ts}.${body}`)),
  );
  return `v1,${btoa(String.fromCharCode(...sig))}`;
}
const now = 1_800_000_000;

describe('verifySvix', () => {
  it('accepts a correct signature and a rotated list containing it', async () => {
    const body = '{"a":1}';
    const sig = await sign('m1', String(now), body);
    expect(await verifySvix(secret, { id: 'm1', timestamp: String(now), signature: sig }, body, now)).toBe(
      true,
    );
    expect(
      await verifySvix(secret, { id: 'm1', timestamp: String(now), signature: `v1,old ${sig}` }, body, now),
    ).toBe(true);
  });
  it('rejects a changed body, wrong id, old timestamp, missing headers or a bad secret', async () => {
    const sig = await sign('m1', String(now), 'x');
    const h = { id: 'm1', timestamp: String(now), signature: sig };
    expect(await verifySvix(secret, h, 'y', now)).toBe(false);
    expect(await verifySvix(secret, { ...h, id: 'm2' }, 'x', now)).toBe(false);
    expect(await verifySvix(secret, h, 'x', now + 600)).toBe(false);
    expect(await verifySvix(secret, { ...h, signature: null }, 'x', now)).toBe(false);
    expect(await verifySvix('nope', h, 'x', now)).toBe(false);
    expect(await verifySvix('whsec_***', h, 'x', now)).toBe(false);
  });
});

describe('parseMailEvent tracking', () => {
  it('tracks delivered, opened and clicked by message id', () => {
    for (const e of ['delivered', 'opened', 'clicked'])
      expect(parseMailEvent({ type: `email.${e}`, data: { to: ['a@x.in'], email_id: 'm1' } })).toEqual({
        kind: 'track',
        messageId: 'm1',
        event: e,
      });
    expect(parseMailEvent({ type: 'email.opened', data: { to: ['a@x.in'] } })).toEqual({ kind: 'ignore' });
  });
  it('carries the message id on a bounce', () => {
    expect(parseMailEvent({ type: 'email.bounced', data: { to: ['a@x.in'], email_id: 'm2' } })).toMatchObject(
      { messageId: 'm2' },
    );
  });
});

describe('parseMailEvent', () => {
  it('suppresses on complaints and permanent bounces, lower-casing the address', () => {
    expect(parseMailEvent({ type: 'email.complained', data: { to: ['A@X.in'] } })).toEqual({
      kind: 'suppress',
      email: 'a@x.in',
      reason: 'complaint',
      messageId: null,
    });
    expect(
      parseMailEvent({ type: 'email.bounced', data: { to: ['a@x.in'], bounce: { type: 'Permanent' } } }),
    ).toMatchObject({ reason: 'bounce' });
    expect(parseMailEvent({ type: 'email.bounced', data: { to: ['a@x.in'] } })).toMatchObject({
      reason: 'bounce',
    });
  });
  it('ignores temporary bounces, other events and junk', () => {
    expect(
      parseMailEvent({ type: 'email.bounced', data: { to: ['a@x.in'], bounce: { type: 'Transient' } } }),
    ).toEqual({ kind: 'ignore' });
    expect(parseMailEvent({ type: 'email.delivered', data: { to: ['a@x.in'] } })).toEqual({ kind: 'ignore' });
    expect(parseMailEvent(null)).toEqual({ kind: 'ignore' });
    expect(parseMailEvent({ type: 'email.complained', data: {} })).toEqual({ kind: 'ignore' });
  });
});
