import { describe, expect, it, vi } from 'vitest';
import { sendAbandonedCarts, type AbandonedRepo } from '@/lib/abandoned-cart-service';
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
  printFromPaise: null,
};
const ctx: MarketingCtx = {
  siteName: 'M',
  siteUrl: 'https://x.in',
  whatsapp: '91',
  postalAddress: 'Pune',
  tokenSecret: 's'.repeat(40),
  campaignId: 'abandoned-cart',
};
const row = { orderId: 'o1', subscriberId: 's1', email: 'a@x.in', artworkIds: ['a1'] };
const repo = (o: Partial<AbandonedRepo> = {}): AbandonedRepo => ({
  claim: vi.fn(async () => [row]),
  unclaim: vi.fn(async () => undefined),
  loadArtworks: vi.fn(async () => [art]),
  ...o,
});

describe('sendAbandonedCarts', () => {
  it('sends one reminder with unsubscribe headers and the piece named', async () => {
    const send = vi.fn(async () => 'id');
    expect(await sendAbandonedCarts(repo(), send, ctx)).toEqual({ sent: 1, failed: 0, skipped: 0 });
    const e = (
      send.mock.calls[0] as unknown as [{ subject: string; text: string; headers?: Record<string, string> }]
    )[0];
    expect(e.subject).toContain('Lotus');
    expect(e.text).toContain('one of one');
    expect(e.headers?.['List-Unsubscribe']).toBeTruthy();
  });
  it('puts the order back in the queue when the send fails', async () => {
    const r = repo();
    expect(
      await sendAbandonedCarts(
        r,
        vi.fn(async () => Promise.reject(new Error('x'))),
        ctx,
      ),
    ).toMatchObject({ failed: 1 });
    expect(r.unclaim).toHaveBeenCalledWith('o1');
  });
  it('sends nothing when the pieces went off sale after the claim', async () => {
    const send = vi.fn();
    expect(await sendAbandonedCarts(repo({ loadArtworks: vi.fn(async () => []) }), send, ctx)).toMatchObject({
      skipped: 1,
      sent: 0,
    });
    expect(send).not.toHaveBeenCalled();
  });
});
