/** Sends the one-time abandoned-checkout reminder (FR-EM-12). The claim marks the order, so nobody is reminded twice. */
import { abandonedCartEmail, type EmailArtwork, type MarketingCtx } from './marketing-emails';
import type { SendEmail } from './resend';

export interface AbandonedRepo {
  claim(
    limit: number,
  ): Promise<{ orderId: string; subscriberId: string; email: string; artworkIds: string[] }[]>;
  /** puts the order back in the queue after a failed send */
  unclaim(orderId: string): Promise<void>;
  /** published artworks only */
  loadArtworks(ids: string[]): Promise<EmailArtwork[]>;
}

export async function sendAbandonedCarts(
  repo: AbandonedRepo,
  send: SendEmail,
  ctx: MarketingCtx,
  limit = 20,
): Promise<{ sent: number; failed: number; skipped: number }> {
  const rows = await repo.claim(limit);
  let sent = 0;
  let failed = 0;
  let skipped = 0;
  for (const r of rows) {
    try {
      const artworks = await repo.loadArtworks(r.artworkIds);
      if (artworks.length === 0) {
        skipped++; // everything went off sale since the claim: nothing true to say
        continue;
      }
      await send(await abandonedCartEmail(artworks, { subscriberId: r.subscriberId, email: r.email }, ctx));
      sent++;
    } catch {
      failed++;
      await repo.unclaim(r.orderId);
    }
  }
  return { sent, failed, skipped };
}
