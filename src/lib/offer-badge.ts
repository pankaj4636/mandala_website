/**
 * Storefront offer badges (FR-OF-09). Uses the same evaluateOffer() as checkout so a badge never
 * promises a discount the cart would refuse. The price shown is an estimate for one unit; the
 * server decides the real discount at checkout.
 */
import type { Paise } from './money';
import { evaluateOffer, type CartLine, type Offer } from './offers';
import type { Artwork, Variant } from './types';

export interface OfferBadge {
  label: string;
  offerName: string;
  /** one-unit price after the offer, for the artwork page; null when it can't be shown honestly */
  discountedPaise: Paise | null;
  originalPaise: Paise | null;
  /** the option the one-unit price refers to, e.g. "A3 print" */
  variantLabel: string | null;
}

const lineFor = (a: Artwork, v: Variant, qty = 1): CartLine => ({
  variantId: v.id,
  artworkId: a.id,
  seriesId: a.series?.id ?? null,
  collectionIds: a.collectionIds ?? [],
  isOriginal: v.isOriginal,
  pricePaise: v.pricePaise,
  qty,
});

function labelFor(o: Offer): string {
  switch (o.kind) {
    case 'percent':
      return `${o.value}% off`;
    case 'flat':
      return `₹${(o.value / 100).toLocaleString('en-IN')} off`;
    case 'free_shipping':
      return 'Free shipping';
    case 'buy_n':
      return `Buy ${o.buyN ?? 2}, get ${o.value}% off`;
  }
}

/**
 * The best live automatic offer that applies to this artwork's in-stock variants, or null.
 * A single-unit estimate is only shown for plain percent/flat offers whose minimum order is met by one unit.
 */
export function badgeFor(artwork: Artwork, offers: readonly Offer[], now: Date): OfferBadge | null {
  const variants = artwork.variants.filter((v) => v.stock > 0);
  let best: { offer: Offer; saving: Paise; variant: Variant } | null = null;
  let anyApplies: { offer: Offer; variant: Variant } | null = null;

  for (const offer of offers) {
    for (const v of variants) {
      // a buy-N offer is judged on N units, since one unit can never qualify
      const units = offer.kind === 'buy_n' && !v.isOriginal ? Math.min(offer.buyN ?? 2, v.stock) : 1;
      const r = evaluateOffer(offer, [lineFor(artwork, v, units)], {
        now,
        customerId: null,
        isFirstOrder: true,
        shippingPaise: 0,
      });
      if (r.ok) {
        anyApplies ??= { offer, variant: v };
        if (!best || r.savingPaise > best.saving) best = { offer, saving: r.savingPaise, variant: v };
      }
    }
  }
  // buy-N and free-shipping offers have no single-unit saving, but still deserve a badge
  const pick = best && best.saving > 0 ? best : anyApplies ? { ...anyApplies, saving: 0 } : null;
  if (!pick) return null;
  const single =
    pick.saving > 0 && pick.offer.kind !== 'buy_n' && pick.offer.minOrderPaise <= pick.variant.pricePaise;
  return {
    label: labelFor(pick.offer),
    offerName: pick.offer.name,
    discountedPaise: single ? pick.variant.pricePaise - pick.saving : null,
    originalPaise: single ? pick.variant.pricePaise : null,
    variantLabel: single ? pick.variant.label : null,
  };
}

/** True while the announcement bar should show (FR-OF-09). */
export function announcementLive(
  a: { enabled: boolean; text: string; starts_at: string | null; ends_at: string | null },
  now: Date,
): boolean {
  if (!a.enabled || !a.text.trim()) return false;
  if (a.starts_at && now < new Date(a.starts_at)) return false;
  if (a.ends_at && now >= new Date(a.ends_at)) return false;
  return true;
}
