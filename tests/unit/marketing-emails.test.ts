import { describe, expect, it } from 'vitest';
import {
  emailBytes,
  MAX_EMAIL_BYTES,
  newArtworkEmail,
  newArtworkSubject,
  unsubscribeLinks,
  utm,
  type EmailArtwork,
  type MarketingCtx,
} from '@/lib/marketing-emails';
import { verifyToken } from '@/lib/signed-token';

const ctx: MarketingCtx = {
  siteName: 'Mandala Art',
  siteUrl: 'https://x.in/',
  whatsapp: '+91 98765 43210',
  postalAddress: '12 MG Road, Pune 411001',
  tokenSecret: 's'.repeat(40),
  campaignId: 'camp1',
};
const art = (o: Partial<EmailArtwork> = {}): EmailArtwork => ({
  id: 'a1',
  slug: 'lotus',
  title: 'Lotus <of> Stillness',
  imageUrl: 'https://img/x.jpg',
  imageAlt: 'Lotus',
  size: '45 × 45 cm',
  medium: 'Micron pen',
  storyExcerpt: 'Drawn over six quiet weeks.',
  originalPricePaise: 3200000,
  printFromPaise: 180000,
  ...o,
});
const r = { subscriberId: 'sub-1', email: 'a@b.in' };

describe('subject', () => {
  it('names one artwork or counts a combined window (FR-EM-05)', () => {
    expect(newArtworkSubject([art()])).toBe('New mandala: Lotus <of> Stillness');
    expect(newArtworkSubject([art(), art({ slug: 'b' })])).toBe('2 new mandalas');
  });
});

describe('utm', () => {
  it('tags links for the campaign report (FR-EM-09)', () => {
    const u = new URL(utm('https://x.in/collection/lotus', 'camp1', 'lotus'));
    expect(Object.fromEntries(u.searchParams)).toEqual({
      utm_source: 'email',
      utm_medium: 'campaign',
      utm_campaign: 'camp1',
      utm_content: 'lotus',
    });
  });
});

describe('unsubscribeLinks', () => {
  it('signs separate unsubscribe and preference tokens for the subscriber', async () => {
    const l = await unsubscribeLinks(ctx, 'sub-1');
    const tok = (u: string) => decodeURIComponent(new URL(u).searchParams.get('t') ?? '');
    expect(await verifyToken(tok(l.unsubscribe), ctx.tokenSecret, 'unsubscribe')).toMatchObject({
      ok: true,
      payload: { sub: 'sub-1' },
    });
    expect(await verifyToken(tok(l.unsubscribe), ctx.tokenSecret, 'preferences')).toMatchObject({
      ok: false,
      reason: 'wrong_purpose',
    });
    expect(await verifyToken(tok(l.preferences), ctx.tokenSecret, 'preferences')).toMatchObject({ ok: true });
  });
});

describe('newArtworkEmail', () => {
  it('builds the artwork card with price, tagged link, WhatsApp and the legal footer (FR-EM-03, FR-EM-07)', async () => {
    const e = await newArtworkEmail([art()], r, ctx);
    expect(e.to).toBe('a@b.in');
    expect(e.html).toContain('Original, one of one · ₹32,000');
    expect(e.html).toContain('utm_campaign=camp1');
    expect(e.html).toContain('https://wa.me/919876543210');
    expect(e.html).toContain('12 MG Road, Pune 411001');
    expect(e.text).toContain('Unsubscribe: https://x.in/unsubscribe?t=');
  });
  it('escapes artwork text and sends one-click unsubscribe headers', async () => {
    const e = await newArtworkEmail([art()], r, ctx);
    expect(e.html).toContain('Lotus &lt;of&gt; Stillness');
    expect(e.html).not.toContain('<of>');
    expect(e.headers?.['List-Unsubscribe']).toMatch(/^<https:\/\/x\.in\/unsubscribe\?t=.+>$/);
    expect(e.headers?.['List-Unsubscribe-Post']).toBe('List-Unsubscribe=One-Click');
  });
  it('shows print price when there is no original, and tolerates a missing image', async () => {
    const e = await newArtworkEmail([art({ originalPricePaise: null, imageUrl: null })], r, ctx);
    expect(e.html).toContain('Prints from ₹1,800');
    expect(e.html).not.toContain('<img');
  });
  it('combines several artworks and stays far below the 100 KB limit (FR-EM-14)', async () => {
    const e = await newArtworkEmail(
      Array.from({ length: 5 }, (_, i) => art({ slug: `s${i}` })),
      r,
      ctx,
    );
    expect(e.subject).toBe('5 new mandalas');
    expect(emailBytes(e)).toBeLessThan(MAX_EMAIL_BYTES);
    expect(e.html.match(/View the artwork/g)).toHaveLength(5);
  });
});

import { offerEmail, offerHeadline } from '@/lib/marketing-emails';

describe('offerEmail', () => {
  const o = {
    name: 'Gift <b>set</b>',
    code: null,
    kind: 'flat' as const,
    value: 50000,
    buyN: null,
    minOrderPaise: 200000,
    endsAt: new Date('2026-12-31T10:00:00Z'),
  };
  it('words each kind of offer', () => {
    expect(offerHeadline({ ...o, kind: 'percent', value: 15 })).toBe('15% off');
    expect(offerHeadline({ ...o, kind: 'free_shipping' })).toBe('Free shipping');
    expect(offerHeadline({ ...o, kind: 'buy_n', buyN: 3, value: 20 })).toBe('Buy 3, get 20% off');
    expect(offerHeadline(o)).toContain('₹500');
  });
  it('escapes the name, says automatic offers apply at checkout, and states the terms', async () => {
    const e = await offerEmail(
      o,
      [],
      { subscriberId: 's1', email: 'a@x.in' },
      {
        siteName: 'M',
        siteUrl: 'https://x.in',
        whatsapp: '91',
        postalAddress: 'Pune',
        tokenSecret: 's'.repeat(40),
        campaignId: 'c',
      },
    );
    expect(e.html).not.toContain('<b>set');
    expect(e.html).toContain('Applied automatically');
    expect(e.text).toContain('Valid until 31 December 2026');
    expect(e.text).toContain('Unsubscribe:');
  });
});
