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

export const SEGMENTS = [
  { value: 'all_opted_in', label: 'Everyone who opted in to offers' },
  { value: 'past_buyers', label: 'Past buyers' },
  { value: 'lapsed_180d', label: 'No order in the last 180 days' },
  { value: 'wishlist', label: 'People who wishlisted one artwork' },
] as const;

export interface OfferCampaignForm {
  offerId: string;
  subject: string;
  segment: string;
  /** artwork whose wishlist holders to reach, when segment is "wishlist" */
  wishlistArtworkId: string;
  /** value of a datetime-local input in IST, or '' to send as soon as possible */
  when: string;
}

export type OfferCampaignPlan =
  | {
      ok: true;
      row: { kind: 'offer'; offer_id: string; subject: string; segment: string; scheduled_for: string };
    }
  | { ok: false; error: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Validates the form and builds the row; pure so the segment text the database trusts is tested. */
export function planOfferCampaign(f: OfferCampaignForm, now = new Date()): OfferCampaignPlan {
  if (!UUID.test(f.offerId)) return { ok: false, error: 'Choose an offer.' };
  const subject = f.subject.trim();
  if (subject.length < 3 || subject.length > 120)
    return { ok: false, error: 'Subject must be 3 to 120 characters.' };
  let segment = f.segment;
  if (segment === 'wishlist') {
    if (!UUID.test(f.wishlistArtworkId)) return { ok: false, error: 'Choose the artwork.' };
    segment = `wishlist:${f.wishlistArtworkId.toLowerCase()}`;
  } else if (!SEGMENTS.some((s) => s.value === segment))
    return { ok: false, error: 'Choose who to send to.' };
  let at = now;
  if (f.when) {
    // the picker has no zone; the artist works in India, so read it as IST
    at = new Date(`${f.when}:00+05:30`);
    if (Number.isNaN(at.getTime())) return { ok: false, error: 'That date is not valid.' };
    if (at.getTime() < now.getTime() - 60_000) return { ok: false, error: 'Pick a time in the future.' };
  }
  return {
    ok: true,
    row: { kind: 'offer', offer_id: f.offerId, subject, segment, scheduled_for: at.toISOString() },
  };
}
