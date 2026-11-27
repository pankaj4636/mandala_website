import { describe, expect, it, vi } from 'vitest';
import {
  cleanUrls,
  submitCommission,
  whatsappSummary,
  type CommissionInput,
  type CommissionRepo,
  type NewCommission,
} from '@/lib/commission-service';
import type { Email } from '@/lib/order-emails';

const prefix = 'https://res.cloudinary.com/demo/';
const good: CommissionInput = {
  name: 'Asha',
  phone: '98765 43210',
  email: 'Asha@X.in',
  occasion: 'Housewarming',
  size: 'A3 (30 × 42 cm)',
  colours: 'teal and gold',
  meaning: 'Names: <Ria> & Dev',
  budgetBand: '₹5,000 to ₹10,000',
  deadline: '2027-03-01',
  referenceUrls: [`${prefix}image/upload/a.jpg`],
  sketchUrl: `${prefix}image/upload/s.png`,
};
function deps(o: { human?: boolean; saveFail?: boolean; mailFail?: boolean } = {}) {
  const created: NewCommission[] = [];
  const repo: CommissionRepo = {
    create: vi.fn(async (c) => {
      if (o.saveFail) throw new Error('db');
      created.push(c);
      return 'CM-0007';
    }),
  };
  return {
    created,
    d: {
      repo,
      verifyHuman: vi.fn(async () => o.human ?? true),
      send: vi.fn(async (_e: Email & { replyTo: string }) => {
        if (o.mailFail) throw new Error('mail');
      }),
      artistEmail: 'artist@x.in',
      whatsappNumber: '919876543210',
      uploadPrefix: prefix,
      today: '2026-11-28',
    },
  };
}

describe('submitCommission', () => {
  it('saves, emails the artist and returns a WhatsApp link with the reference', async () => {
    const { d, created } = deps();
    const r = await submitCommission(good, d);
    expect(r).toMatchObject({ ok: true, ref: 'CM-0007' });
    expect(created[0]).toMatchObject({
      phone: '9876543210',
      email: 'asha@x.in',
      occasion: 'Housewarming',
      sketchUrl: `${prefix}image/upload/s.png`,
    });
    const mail = d.send.mock.calls[0]?.[0];
    expect(mail?.subject).toContain('CM-0007');
    expect(mail?.html).toContain('&lt;Ria&gt; &amp; Dev');
    if (r.ok) {
      expect(r.whatsappUrl).toContain('wa.me/919876543210');
      expect(decodeURIComponent(r.whatsappUrl)).toContain('CM-0007');
    }
  });
  it('validates contact details and dates with the field named', async () => {
    const { d } = deps();
    expect(await submitCommission({ ...good, name: '' }, d)).toMatchObject({ ok: false, field: 'name' });
    expect(await submitCommission({ ...good, phone: '12' }, d)).toMatchObject({ ok: false, field: 'phone' });
    expect(await submitCommission({ ...good, email: 'x' }, d)).toMatchObject({ ok: false, field: 'email' });
    expect(await submitCommission({ ...good, deadline: '2026-01-01' }, d)).toMatchObject({
      ok: false,
      field: 'deadline',
    });
    expect(await submitCommission({ ...good, deadline: 'tomorrow' }, d)).toMatchObject({
      ok: false,
      field: 'deadline',
    });
    expect(d.repo.create).not.toHaveBeenCalled();
  });
  it('accepts only our own Cloudinary URLs, at most three', async () => {
    const { d } = deps();
    expect(
      await submitCommission({ ...good, referenceUrls: ['https://evil.example/a.jpg'] }, d),
    ).toMatchObject({ ok: false, field: 'referenceUrls' });
    expect(
      await submitCommission({ ...good, referenceUrls: Array(4).fill(`${prefix}a.jpg`) }, d),
    ).toMatchObject({ ok: false });
    expect(await submitCommission({ ...good, sketchUrl: 'http://x.in/s.png' }, d)).toMatchObject({
      ok: false,
      field: 'sketchUrl',
    });
    expect(cleanUrls(undefined, prefix, 3)).toEqual([]);
  });
  it('keeps a valid artwork slug and drops a bad one', async () => {
    const a = deps();
    await submitCommission({ ...good, referenceArtworkSlug: 'lotus-of-stillness' }, a.d);
    expect(a.created[0]?.referenceArtworkSlug).toBe('lotus-of-stillness');
    const b = deps();
    await submitCommission({ ...good, referenceArtworkSlug: '../x' }, b.d);
    expect(b.created[0]?.referenceArtworkSlug).toBeNull();
  });
  it('drops unknown dropdown values instead of storing them', async () => {
    const { d, created } = deps();
    await submitCommission({ ...good, budgetBand: 'free please', size: 'huge' }, d);
    expect(created[0]).toMatchObject({ budgetBand: null, size: null });
  });
  it('honeypot sends nothing; failed human check is refused', async () => {
    const a = deps();
    expect(await submitCommission({ ...good, website: 'spam' }, a.d)).toMatchObject({ ok: true });
    expect(a.d.repo.create).not.toHaveBeenCalled();
    expect(await submitCommission(good, deps({ human: false }).d)).toMatchObject({ ok: false, status: 403 });
  });
  it('reports a save failure, but a failed email does not lose the request', async () => {
    expect(await submitCommission(good, deps({ saveFail: true }).d)).toMatchObject({
      ok: false,
      status: 502,
    });
    const m = deps({ mailFail: true });
    expect(await submitCommission(good, m.d)).toMatchObject({ ok: true, ref: 'CM-0007' });
  });
});

describe('whatsappSummary', () => {
  it('includes the ref and the choices made', () => {
    const t = whatsappSummary(
      { occasion: 'Gift for someone', size: null, colours: 'blue' } as NewCommission,
      'CM-0001',
    );
    expect(t).toContain('CM-0001');
    expect(t).toContain('gift for someone');
    expect(t).toContain('colours: blue');
  });
});

import { signUpload } from '@/lib/cloudinary';

describe('signUpload', () => {
  it('matches the documented Cloudinary signature recipe (sorted params + secret, SHA-1)', async () => {
    const r = await signUpload('secret', 'commissions', 1700000000);
    const data = new TextEncoder().encode(
      'allowed_formats=jpg,jpeg,png,webp&folder=commissions&timestamp=1700000000&transformation=c_limit,w_4000,h_4000secret',
    );
    const want = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-1', data)), (b) =>
      b.toString(16).padStart(2, '0'),
    ).join('');
    expect(r.signature).toBe(want);
    expect(r.params).toEqual({
      allowed_formats: 'jpg,jpeg,png,webp',
      folder: 'commissions',
      timestamp: 1700000000,
      transformation: 'c_limit,w_4000,h_4000',
    });
  });
});
