/**
 * Sends due email campaigns (FR-EM-01, FR-EM-02, FR-EM-07). Called by a cron endpoint every few minutes.
 * Each run sends at most `batch` emails, so the Worker stays inside its time limit; a big audience is finished
 * over several runs. The send is recorded BEFORE the email goes out, so a crash can never double-email anyone.
 */
import { newArtworkEmail, newArtworkSubject, type EmailArtwork, type MarketingCtx } from './marketing-emails';
import type { SendEmail } from './resend';

export interface Campaign {
  id: string;
  kind: string;
  subject: string;
  artwork_ids: string[];
}

export interface CampaignRepo {
  claimDue(): Promise<Campaign | null>;
  /** published artworks only, in the order given */
  loadArtworks(ids: string[]): Promise<EmailArtwork[]>;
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

  const artworks = c.kind === 'new_artwork' ? await repo.loadArtworks(c.artwork_ids) : [];
  // everything was unpublished or deleted before the send time: nothing to announce
  if (c.kind !== 'new_artwork' || artworks.length === 0) {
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
      const email = await newArtworkEmail(artworks, { subscriberId: p.subscriberId, email: p.email }, ctx);
      const id = await send({ ...email, subject: c.subject || newArtworkSubject(artworks) });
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
