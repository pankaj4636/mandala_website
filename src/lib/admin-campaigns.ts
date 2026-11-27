/** Campaign report numbers (FR-EM-09). Pure so the percentages are tested and never divide by zero. */
export interface CampaignRow {
  id: string;
  kind: string;
  subject: string;
  status: string;
  scheduled_for: string;
  sent_count: number;
  delivered_count: number;
  open_count: number;
  click_count: number;
  order_count: number;
  revenue_paise: number;
}

export const pct = (part: number, whole: number): string =>
  whole > 0 ? `${Math.round((part / whole) * 100)}%` : 'n/a';

export const KIND_LABEL: Record<string, string> = {
  new_artwork: 'New artwork',
  offer: 'Offer',
  newsletter: 'Newsletter',
  welcome: 'Welcome',
  abandoned_cart: 'Abandoned cart',
  stock_alert: 'Notify me',
};

export function reportLine(c: CampaignRow): {
  sent: number;
  delivered: string;
  opened: string;
  clicked: string;
  orders: number;
  revenuePaise: number;
} {
  // before delivery data arrives, rates are measured against what was sent
  const base = c.delivered_count > 0 ? c.delivered_count : c.sent_count;
  return {
    sent: c.sent_count,
    delivered: pct(c.delivered_count, c.sent_count),
    opened: pct(c.open_count, base),
    clicked: pct(c.click_count, base),
    orders: c.order_count,
    revenuePaise: c.revenue_paise,
  };
}

/** A campaign can be cancelled only while it has not started sending. */
export const canCancel = (c: Pick<CampaignRow, 'status'>): boolean => c.status === 'scheduled';
