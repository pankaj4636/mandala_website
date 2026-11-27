/** Sends the "back in stock" and "similar piece" emails people asked for (FR-EM-13). */
import { stockAlertEmail, type EmailArtwork, type MarketingCtx } from './marketing-emails';
import type { SendEmail } from './resend';

export interface Alert {
  alertId: string;
  email: string;
  kind: 'back_in_stock' | 'similar';
  artworkId: string;
  variantLabel: string | null;
}

export interface StockAlertRepo {
  claim(limit: number): Promise<Alert[]>;
  /** puts a request back so the next run retries it */
  unclaim(alertId: string): Promise<void>;
  loadArtworks(ids: string[]): Promise<EmailArtwork[]>;
}

export async function sendStockAlerts(
  repo: StockAlertRepo,
  send: SendEmail,
  ctx: Omit<MarketingCtx, 'tokenSecret'>,
  limit = 20,
): Promise<{ sent: number; failed: number }> {
  const alerts = await repo.claim(limit);
  if (alerts.length === 0) return { sent: 0, failed: 0 };
  const artworks = await repo.loadArtworks([...new Set(alerts.map((a) => a.artworkId))]);
  let sent = 0;
  let failed = 0;
  for (const a of alerts) {
    // the artwork was unpublished between the claim and now: leave the request for later
    const art = artworks.find((x) => x.id === a.artworkId);
    if (!art) {
      await repo.unclaim(a.alertId);
      continue;
    }
    try {
      await send(stockAlertEmail(a.kind, art, a.email, a.variantLabel, ctx));
      sent++;
    } catch {
      failed++;
      await repo.unclaim(a.alertId);
    }
  }
  return { sent, failed };
}
