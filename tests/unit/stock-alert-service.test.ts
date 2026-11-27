import { describe, expect, it, vi } from 'vitest';
import type { Email } from '@/lib/order-emails';
import { stockAlertEmail, type EmailArtwork } from '@/lib/marketing-emails';
import { sendStockAlerts, type Alert, type StockAlertRepo } from '@/lib/stock-alert-service';

const art: EmailArtwork = {
  id: 'a1',
  slug: 'lotus',
  title: 'Lotus <1>',
  imageUrl: null,
  imageAlt: 'Lotus',
  size: null,
  medium: null,
  storyExcerpt: '',
  originalPricePaise: null,
  printFromPaise: 80000,
};
const ctx = {
  siteName: 'Mandala',
  siteUrl: 'https://x.in',
  whatsapp: '919999999999',
  postalAddress: '1 Road, Pune',
  campaignId: 'notify-me',
};
const alert: Alert = {
  alertId: 'n1',
  email: 'a@x.in',
  kind: 'back_in_stock',
  artworkId: 'a1',
  variantLabel: 'A4 print',
};
const repo = (alerts = [alert], arts = [art]): StockAlertRepo => ({
  claim: vi.fn(async () => alerts),
  unclaim: vi.fn(async () => undefined),
  loadArtworks: vi.fn(async () => arts),
});

describe('stockAlertEmail', () => {
  it('names the print, escapes the title and has no list headers', () => {
    const e = stockAlertEmail('back_in_stock', art, 'a@x.in', 'A4 print', ctx);
    expect(e.subject).toBe('Lotus <1> (A4 print) is back in stock');
    expect(e.html).toContain('Lotus &lt;1&gt;');
    expect(e.html).toContain('utm_campaign=notify-me');
    expect(e.headers).toBeUndefined();
    expect(e.text).toContain('one-time message');
  });
  it('words the similar-piece alert differently', () => {
    expect(stockAlertEmail('similar', art, 'a@x.in', null, ctx).subject).toContain(
      'A new piece you might love',
    );
  });
});

describe('sendStockAlerts', () => {
  it('sends one email per request', async () => {
    const send = vi.fn(async (_e: Email) => undefined);
    expect(await sendStockAlerts(repo(), send, ctx)).toEqual({ sent: 1, failed: 0 });
    expect(send.mock.calls[0]?.[0]).toMatchObject({ to: 'a@x.in' });
  });
  it('re-queues a request when the send fails or the artwork is gone', async () => {
    const r = repo();
    await sendStockAlerts(r, vi.fn().mockRejectedValue(new Error('x')), ctx);
    expect(r.unclaim).toHaveBeenCalledWith('n1');
    const r2 = repo([alert], []);
    const send = vi.fn();
    expect(await sendStockAlerts(r2, send, ctx)).toEqual({ sent: 0, failed: 0 });
    expect(r2.unclaim).toHaveBeenCalledWith('n1');
    expect(send).not.toHaveBeenCalled();
  });
  it('does nothing when no requests can be served', async () => {
    const r = repo([]);
    expect(await sendStockAlerts(r, vi.fn(), ctx)).toEqual({ sent: 0, failed: 0 });
    expect(r.loadArtworks).not.toHaveBeenCalled();
  });
});
