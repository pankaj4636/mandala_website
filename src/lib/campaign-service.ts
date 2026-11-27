/**
 * Sends due email campaigns (FR-EM-01, FR-EM-02, FR-EM-07). Called by a cron endpoint every few minutes.
 * Each run sends at most `batch` emails, so the Worker stays inside its time limit; a big audience is finished
 * over several runs. The send is recorded BEFORE the email goes out, so a crash can never double-email anyone.
 */
import {
  newArtworkEmail,
  offerEmail,
  type EmailArtwork,
  type MarketingCtx,
  type OfferInfo,
} from './marketing-emails';
import type { Email } from './order-emails';
import type { SendEmail } from './resend';

export interface Campaign {
  id: string;
  kind: string;
  subject: string;
  artwork_ids: string[];
  offer_id?: string | null;
}

export interface CampaignRepo {
  claimDue(): Promise<Campaign | null>;
  /** published artworks only, in the order given */
  loadArtworks(ids: string[]): Promise<EmailArtwork[]>;
  /** the offer if it is still active and not expired */
  loadOffer(offerId: string): Promise<OfferInfo | null>;
  pending(campaignId: string, limit: number): Promise<{ subscriberId: string; email: string }[]>;
  /** false when this person already has a send row for the campaign */
  begin(campaignId: string, subscriberId: string): Promise<boolean>;
  markSent(campaignId: string, subscriberId: string, messageId: string | null): Promise<void>;
  markFailed(campaignId: string, subscriberId: string, error: string): Promise<void>;
  finish(campaignId: string): Promise<void>;
  cancel(campaignId: string): Promise<void>;
}

export interface RunResult {
  campaignId: string | null;
  sent: number;
  failed: number;
  finished: boolean;
}

export async function runDueCampaign(
  repo: CampaignRepo,
  send: SendEmail,
  ctxFor: (campaignId: string) => MarketingCtx,
  batch = 40,
): Promise<RunResult> {
  const c = await repo.claimDue();
  if (!c) return { campaignId: null, sent: 0, failed: 0, finished: false };

  const artworks = c.artwork_ids.length ? await repo.loadArtworks(c.artwork_ids) : [];
  const offer = c.kind === 'offer' && c.offer_id ? await repo.loadOffer(c.offer_id) : null;
  // nothing left to announce: artworks all unpublished, offer ended or switched off, or an unsupported kind
  const sendable =
    c.kind === 'new_artwork' ? artworks.length > 0 : c.kind === 'offer' ? offer !== null : false;
  if (!sendable) {
    await repo.cancel(c.id);
    return { campaignId: c.id, sent: 0, failed: 0, finished: true };
  }

  const ctx = ctxFor(c.id);
  const people = await repo.pending(c.id, batch);
  let sent = 0;
  let failed = 0;
  for (const p of people) {
    if (!(await repo.begin(c.id, p.subscriberId))) continue;
    try {
      const who = { subscriberId: p.subscriberId, email: p.email };
      const email =
        offer !== null
          ? await offerEmail(offer, artworks, who, ctx, c.subject)
          : await newArtworkEmail(artworks, who, ctx);
      const id = await send({ ...email, subject: c.subject || email.subject });
      await repo.markSent(c.id, p.subscriberId, typeof id === 'string' ? id : null);
      sent++;
    } catch (e) {
      await repo.markFailed(c.id, p.subscriberId, e instanceof Error ? e.message : 'send failed');
      failed++;
    }
  }
  const finished = people.length < batch;
  if (finished) await repo.finish(c.id);
  return { campaignId: c.id, sent, failed, finished };
}

/** Renders a campaign for one address without sending to anyone else: the "send test to me" preview. */
export async function buildTestEmail(
  repo: Pick<CampaignRepo, 'loadArtworks' | 'loadOffer'>,
  c: Campaign,
  to: string,
  ctx: MarketingCtx,
): Promise<{ ok: true; email: Email } | { ok: false; reason: string }> {
  const artworks = c.artwork_ids.length ? await repo.loadArtworks(c.artwork_ids) : [];
  const who = { subscriberId: '00000000-0000-0000-0000-000000000000', email: to };
  let email: Email;
  if (c.kind === 'offer') {
    const offer = c.offer_id ? await repo.loadOffer(c.offer_id) : null;
    if (!offer) return { ok: false, reason: 'That offer has ended or is switched off.' };
    email = await offerEmail(offer, artworks, who, ctx, c.subject);
  } else if (c.kind === 'new_artwork') {
    if (artworks.length === 0) return { ok: false, reason: 'None of its artworks are published.' };
    email = await newArtworkEmail(artworks, who, ctx);
  } else return { ok: false, reason: 'This kind of campaign cannot be previewed.' };
  return { ok: true, email: { ...email, to, subject: `[TEST] ${c.subject || email.subject}` } };
}
