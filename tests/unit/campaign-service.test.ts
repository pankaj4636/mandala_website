import { describe, expect, it, vi } from 'vitest';
import { runDueCampaign, type Campaign, type CampaignRepo } from '@/lib/campaign-service';
import { storyExcerpt } from '@/lib/campaign-supabase';
import type { Email } from '@/lib/order-emails';
import type { EmailArtwork, MarketingCtx } from '@/lib/marketing-emails';

const art: EmailArtwork = {
  id: 'a1',
  slug: 'lotus',
  title: 'Lotus',
  imageUrl: null,
  imageAlt: 'Lotus',
  size: null,
  medium: null,
  storyExcerpt: '',
  originalPricePaise: 500000,
  printFromPaise: 80000,
};
const ctx: MarketingCtx = {
  siteName: 'Mandala',
  siteUrl: 'https://x.in',
  whatsapp: '919999999999',
  postalAddress: '1 Road, Pune',
  tokenSecret: 's'.repeat(40),
  campaignId: 'c1',
};
const camp: Campaign = { id: 'c1', kind: 'new_artwork', subject: '1 new mandala', artwork_ids: ['a1'] };

function repo(o: Partial<CampaignRepo> & { people?: number } = {}): CampaignRepo {
  const people = Array.from({ length: o.people ?? 2 }, (_, i) => ({
    subscriberId: `s${i}`,
    email: `p${i}@x.in`,
  }));
  return {
    claimDue: vi.fn(async () => camp),
    loadArtworks: vi.fn(async () => [art]),
    loadOffer: vi.fn(async () => null),
    pending: vi.fn(async (_c, limit) => people.slice(0, limit)),
    begin: vi.fn(async () => true),
    markSent: vi.fn(async () => undefined),
    markFailed: vi.fn(async () => undefined),
    finish: vi.fn(async () => undefined),
    cancel: vi.fn(async () => undefined),
    ...o,
  };
}

describe('runDueCampaign', () => {
  it('does nothing when no campaign is due', async () => {
    const send = vi.fn();
    expect(await runDueCampaign(repo({ claimDue: vi.fn(async () => null) }), send, () => ctx)).toEqual({
      campaignId: null,
      sent: 0,
      failed: 0,
      finished: false,
    });
    expect(send).not.toHaveBeenCalled();
  });
  it('sends to everyone, with unsubscribe headers, and finishes', async () => {
    const send = vi.fn(async (_e: Email) => undefined);
    const r = repo();
    const res = await runDueCampaign(r, send, () => ctx);
    expect(res).toMatchObject({ sent: 2, failed: 0, finished: true });
    expect(send).toHaveBeenCalledTimes(2);
    expect(send.mock.calls[0]?.[0]).toMatchObject({ to: 'p0@x.in', subject: '1 new mandala' });
    expect(send.mock.calls[0]?.[0]?.headers?.['List-Unsubscribe']).toContain('/unsubscribe?t=');
    expect(r.finish).toHaveBeenCalledWith('c1');
    expect(r.markSent).toHaveBeenCalledWith('c1', 's0', null);
  });
  it('sends only one batch per run and leaves the campaign open when more remain', async () => {
    const r = repo({ people: 5 });
    const res = await runDueCampaign(
      r,
      async () => undefined,
      () => ctx,
      2,
    );
    expect(res).toMatchObject({ sent: 2, finished: false });
    expect(r.finish).not.toHaveBeenCalled();
  });
  it('skips people who already have a send row (no double emails)', async () => {
    const send = vi.fn(async () => undefined);
    const res = await runDueCampaign(repo({ begin: vi.fn(async () => false) }), send, () => ctx);
    expect(res.sent).toBe(0);
    expect(send).not.toHaveBeenCalled();
  });
  it('records a failed send and carries on with the rest', async () => {
    const send = vi.fn().mockRejectedValueOnce(new Error('Resend 500')).mockResolvedValue(undefined);
    const r = repo();
    const res = await runDueCampaign(r, send, () => ctx);
    expect(res).toMatchObject({ sent: 1, failed: 1 });
    expect(r.markFailed).toHaveBeenCalledWith('c1', 's0', 'Resend 500');
  });
  it('cancels a campaign whose artworks are no longer published', async () => {
    const r = repo({ loadArtworks: vi.fn(async () => []) });
    const send = vi.fn();
    expect(await runDueCampaign(r, send, () => ctx)).toMatchObject({ finished: true, sent: 0 });
    expect(r.cancel).toHaveBeenCalledWith('c1');
    expect(send).not.toHaveBeenCalled();
  });
});

describe('storyExcerpt', () => {
  it('strips tags, collapses spaces and cuts at a word', () => {
    expect(storyExcerpt('<p>Hello&nbsp;<b>world</b></p>')).toBe('Hello world');
    expect(storyExcerpt(null)).toBe('');
    const long = storyExcerpt(`<p>${'word '.repeat(100)}</p>`);
    expect(long.length).toBeLessThanOrEqual(222);
    expect(long.endsWith('…')).toBe(true);
  });

  describe('offer campaigns', () => {
    const offerCamp: Campaign = {
      id: 'c2',
      kind: 'offer',
      subject: 'Diwali',
      artwork_ids: [],
      offer_id: 'o1',
    };
    const info = {
      name: 'Diwali sale',
      code: 'DIWALI10',
      kind: 'percent' as const,
      value: 10,
      buyN: null,
      minOrderPaise: 0,
      endsAt: null,
    };
    it('sends the offer email with the code, to the whole batch', async () => {
      const send = vi.fn(async (_e: Email) => undefined);
      const r = repo({ claimDue: vi.fn(async () => offerCamp), loadOffer: vi.fn(async () => info) });
      const res = await runDueCampaign(r, send, () => ctx);
      expect(res).toMatchObject({ sent: 2, finished: true });
      const e = send.mock.calls[0]?.[0] as Email;
      expect(e.subject).toBe('Diwali');
      expect(e.text).toContain('DIWALI10');
      expect(e.html).toContain('10% off');
      expect(e.headers?.['List-Unsubscribe']).toBeTruthy();
    });
    it('cancels when the offer has ended or been switched off', async () => {
      const send = vi.fn();
      const r = repo({ claimDue: vi.fn(async () => offerCamp) });
      expect(await runDueCampaign(r, send, () => ctx)).toMatchObject({ sent: 0, finished: true });
      expect(r.cancel).toHaveBeenCalledWith('c2');
      expect(send).not.toHaveBeenCalled();
    });
    it('cancels kinds it cannot send yet instead of emailing the wrong thing', async () => {
      const r = repo({ claimDue: vi.fn(async () => ({ ...offerCamp, kind: 'newsletter' })) });
      await runDueCampaign(r, vi.fn(), () => ctx);
      expect(r.cancel).toHaveBeenCalled();
    });
  });
});

import { buildTestEmail } from '@/lib/campaign-service';

describe('buildTestEmail', () => {
  const r = repo();
  it('marks the subject, goes only to the given address and uses a throwaway subscriber id', async () => {
    const out = await buildTestEmail(r, camp, 'me@x.in', ctx);
    expect(out.ok && out.email.to).toBe('me@x.in');
    expect(out.ok && out.email.subject).toBe('[TEST] 1 new mandala');
  });
  it('explains why it cannot preview', async () => {
    expect(
      await buildTestEmail(repo({ loadArtworks: vi.fn(async () => []) }), camp, 'me@x.in', ctx),
    ).toMatchObject({ ok: false });
    expect(await buildTestEmail(r, { ...camp, kind: 'offer', offer_id: 'o1' }, 'me@x.in', ctx)).toMatchObject(
      { ok: false },
    );
    expect(await buildTestEmail(r, { ...camp, kind: 'newsletter' }, 'me@x.in', ctx)).toMatchObject({
      ok: false,
    });
  });
});
