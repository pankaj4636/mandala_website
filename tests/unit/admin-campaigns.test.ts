import { describe, expect, it } from 'vitest';
import { canCancel, pct, reportLine, type CampaignRow } from '@/lib/admin-campaigns';

const c = (o: Partial<CampaignRow> = {}): CampaignRow => ({
  id: '1',
  kind: 'new_artwork',
  subject: 's',
  status: 'sent',
  scheduled_for: '',
  sent_count: 100,
  delivered_count: 98,
  open_count: 49,
  click_count: 10,
  order_count: 2,
  revenue_paise: 500000,
  ...o,
});

describe('reportLine', () => {
  it('measures opens and clicks against delivered mail', () => {
    expect(reportLine(c())).toEqual({
      sent: 100,
      delivered: '98%',
      opened: '50%',
      clicked: '10%',
      orders: 2,
      revenuePaise: 500000,
    });
  });
  it('falls back to sent when nothing is marked delivered yet, and never divides by zero', () => {
    expect(reportLine(c({ delivered_count: 0 })).opened).toBe('49%');
    expect(reportLine(c({ sent_count: 0, delivered_count: 0, open_count: 0 })).delivered).toBe('n/a');
    expect(pct(1, 0)).toBe('n/a');
  });
});

describe('canCancel', () => {
  it('only before sending starts', () => {
    expect(canCancel({ status: 'scheduled' })).toBe(true);
    for (const s of ['sending', 'sent', 'cancelled']) expect(canCancel({ status: s })).toBe(false);
  });
});

import { planOfferCampaign } from '@/lib/admin-campaigns';

describe('planOfferCampaign', () => {
  const id = '11111111-2222-3333-4444-555555555555';
  const now = new Date('2026-11-28T00:00:00Z');
  const form = {
    offerId: id,
    subject: 'Diwali offer',
    segment: 'past_buyers',
    wishlistArtworkId: '',
    when: '',
  };
  it('sends now when no time is given', () => {
    expect(planOfferCampaign(form, now)).toEqual({
      ok: true,
      row: {
        kind: 'offer',
        offer_id: id,
        subject: 'Diwali offer',
        segment: 'past_buyers',
        scheduled_for: now.toISOString(),
      },
    });
  });
  it('reads the picked time as IST', () => {
    const p = planOfferCampaign({ ...form, when: '2026-12-01T10:00' }, now);
    expect(p.ok && p.row.scheduled_for).toBe('2026-12-01T04:30:00.000Z');
  });
  it('builds the wishlist segment from the artwork id only', () => {
    const p = planOfferCampaign({ ...form, segment: 'wishlist', wishlistArtworkId: id }, now);
    expect(p.ok && p.row.segment).toBe(`wishlist:${id}`);
    expect(planOfferCampaign({ ...form, segment: 'wishlist', wishlistArtworkId: 'x' }, now).ok).toBe(false);
  });
  it('rejects bad input', () => {
    expect(planOfferCampaign({ ...form, offerId: '' }, now).ok).toBe(false);
    expect(planOfferCampaign({ ...form, subject: 'x' }, now).ok).toBe(false);
    expect(planOfferCampaign({ ...form, segment: 'everyone' }, now).ok).toBe(false);
    expect(planOfferCampaign({ ...form, when: '2026-11-01T10:00' }, now).ok).toBe(false);
  });
});
