import { describe, expect, it, vi } from 'vitest';
import { submitContact, type ContactInput } from '@/lib/contact-service';
import { verifyTurnstile } from '@/lib/turnstile';
import type { Email } from '@/lib/order-emails';
import { faqs } from '@/content/faq';

const good: ContactInput = {
  name: 'Asha',
  email: 'Asha@X.in',
  phone: '98765 43210',
  message: 'Do you ship to Goa with <b>framing</b>?',
};
const deps = (o: { human?: boolean; fail?: boolean } = {}) => ({
  verifyHuman: vi.fn(async () => o.human ?? true),
  send: vi.fn(async (_e: Email & { replyTo: string }) => {
    if (o.fail) throw new Error('x');
  }),
  artistEmail: 'artist@x.in',
});

describe('submitContact', () => {
  it('emails the artist with reply-to set, escaping the message', async () => {
    const d = deps();
    expect(await submitContact(good, d)).toMatchObject({ ok: true });
    const e = d.send.mock.calls[0]?.[0];
    expect(e).toMatchObject({ to: 'artist@x.in', replyTo: 'asha@x.in' });
    expect(e?.html).toContain('&lt;b&gt;framing&lt;/b&gt;');
    expect(e?.text).toContain('9876543210');
  });
  it('a filled honeypot looks like success and sends nothing', async () => {
    const d = deps();
    expect(await submitContact({ ...good, website: 'http://spam' }, d)).toMatchObject({ ok: true });
    expect(d.send).not.toHaveBeenCalled();
  });
  it('rejects bad fields with a clear message', async () => {
    const d = deps();
    expect(await submitContact({ ...good, name: 'A' }, d)).toMatchObject({ ok: false, status: 400 });
    expect(await submitContact({ ...good, email: 'nope' }, d)).toMatchObject({ ok: false, status: 400 });
    expect(await submitContact({ ...good, phone: '123' }, d)).toMatchObject({ ok: false, status: 400 });
    expect(await submitContact({ ...good, message: 'hi' }, d)).toMatchObject({ ok: false, status: 400 });
    expect(await submitContact({ ...good, phone: '' }, d)).toMatchObject({ ok: true });
    expect(d.send).toHaveBeenCalledTimes(1);
  });
  it('refuses when the human check fails and reports a send failure', async () => {
    expect(await submitContact(good, deps({ human: false }))).toMatchObject({ ok: false, status: 403 });
    expect(await submitContact(good, deps({ fail: true }))).toMatchObject({ ok: false, status: 502 });
  });
});

describe('verifyTurnstile', () => {
  it('passes when not configured, and fails closed on a missing or bad token', async () => {
    expect(await verifyTurnstile(undefined, undefined, null)).toBe(true);
    expect(await verifyTurnstile('s', '', null)).toBe(false);
    expect(await verifyTurnstile('s', 42, null)).toBe(false);
  });
  it('follows the siteverify answer and fails closed on errors', async () => {
    const ok = vi.fn(async () => Response.json({ success: true }));
    expect(await verifyTurnstile('s', 'tok', '1.2.3.4', ok as unknown as typeof fetch)).toBe(true);
    const no = vi.fn(async () => Response.json({ success: false }));
    expect(await verifyTurnstile('s', 'tok', null, no as unknown as typeof fetch)).toBe(false);
    const boom = vi.fn(async () => {
      throw new Error('net');
    });
    expect(await verifyTurnstile('s', 'tok', null, boom as unknown as typeof fetch)).toBe(false);
  });
});

describe('faqs', () => {
  it('covers the topics the SRS lists (FR-CT-04)', () => {
    const all = faqs
      .map((f) => f.q)
      .join(' ')
      .toLowerCase();
    for (const w of ['shipping', 'framing', 'care', 'return', 'commission', 'size']) expect(all).toContain(w);
  });
});
