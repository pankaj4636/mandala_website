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
