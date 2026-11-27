/**
 * Offer engine (SRS §4.12). Pure functions: the server runs these at checkout with prices
 * and offers loaded from the database, never with values sent by the browser (NFR-SC-02).
 * Usage limits (total / per customer) are enforced atomically in the database by
 * reserve_offer_use(); everything else is decided here.
 */
import { assertPaise, percentOf, type Paise } from './money';

export type OfferKind = 'percent' | 'flat' | 'free_shipping' | 'buy_n';
export type OfferScope = 'all' | 'prints' | 'originals' | 'artworks' | 'series' | 'collection';

export interface Offer {
  id: string;
  name: string;
  code: string | null; // null = automatic offer
  kind: OfferKind;
  value: number; // percent for percent/buy_n, paise for flat
  buyN: number | null;
  maxDiscountPaise: Paise | null;
  minOrderPaise: Paise;
  scope: OfferScope;
  scopeIds: readonly string[];
  includeOriginals: boolean;
  firstOrderOnly: boolean;
  membersOnly: boolean;
  customerId: string | null; // personal code
  startsAt: Date | null;
  endsAt: Date | null;
  active: boolean;
}

export interface CartLine {
  variantId: string;
  artworkId: string;
  seriesId: string | null;
  collectionIds: readonly string[];
  isOriginal: boolean;
  pricePaise: Paise;
  qty: number;
}

export interface OfferContext {
  now: Date;
  customerId: string | null; // signed-in customer, or null for guests
  isFirstOrder: boolean;
  /** shipping that would be charged without any offer — used to value free-shipping offers */
  shippingPaise: Paise;
}

export type RejectReason =
  | 'not_found'
  | 'not_started'
  | 'expired'
  | 'min_not_met'
  | 'members_only'
  | 'first_order_only'
  | 'not_yours'
  | 'not_applicable'
  | 'used_up'
  | 'already_used';

export type OfferResult =
  | {
      ok: true;
      offer: Offer;
      discountPaise: Paise;
      freeShipping: boolean;
      /** total the customer saves, including shipping waived */
      savingPaise: Paise;
    }
  | { ok: false; offer: Offer | null; reason: RejectReason };

/** FR-OF-08: clear, specific messages for the cart. */
export function rejectMessage(reason: RejectReason, offer?: Offer | null): string {
  switch (reason) {
    case 'not_found':
      return 'That code isn’t valid. Please check the spelling.';
    case 'not_started':
      return offer?.startsAt
        ? `This code starts on ${offer.startsAt.toLocaleDateString('en-IN', { day: 'numeric', month: 'long' })}.`
        : 'This code isn’t active yet.';
    case 'expired':
      return 'This code has expired.';
    case 'min_not_met':
      return offer
        ? `Add ₹${Math.ceil(offer.minOrderPaise / 100).toLocaleString('en-IN')} or more to use this code.`
        : 'Your order is below the minimum for this code.';
    case 'members_only':
      return 'Sign in to use this code — it’s for registered customers.';
    case 'first_order_only':
      return 'This code is for your first order only.';
    case 'not_yours':
      return 'This code belongs to another account.';
    case 'not_applicable':
      return 'This code isn’t valid for the items in your cart.';
    case 'used_up':
      return 'This code has reached its limit.';
    case 'already_used':
      return 'You’ve already used this code.';
  }
}

const lineTotal = (l: CartLine): Paise => l.pricePaise * l.qty;
const sum = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0);

export function subtotal(lines: readonly CartLine[]): Paise {
  return sum(lines.map(lineTotal));
}

/** Lines this offer can discount (scope + FR-OF-05 originals rule). */
export function eligibleLines(offer: Offer, lines: readonly CartLine[]): CartLine[] {
  const ids = new Set(offer.scopeIds);
  const inScope = lines.filter((l) => {
    switch (offer.scope) {
      case 'all':
        return true;
      case 'prints':
        return !l.isOriginal;
      case 'originals':
        return l.isOriginal;
      case 'artworks':
        return ids.has(l.artworkId);
      case 'series':
        return l.seriesId !== null && ids.has(l.seriesId);
      case 'collection':
        return l.collectionIds.some((c) => ids.has(c));
    }
  });
  // FR-OF-05: originals are excluded from automatic offers unless the admin opted in.
  const excludeOriginals = offer.code === null && !offer.includeOriginals && offer.scope !== 'originals';
  return excludeOriginals ? inScope.filter((l) => !l.isOriginal) : inScope;
}

export function evaluateOffer(offer: Offer, lines: readonly CartLine[], ctx: OfferContext): OfferResult {
  const reject = (reason: RejectReason): OfferResult => ({ ok: false, offer, reason });

  if (!offer.active) return reject('not_found');
  if (offer.startsAt && ctx.now < offer.startsAt) return reject('not_started');
  if (offer.endsAt && ctx.now >= offer.endsAt) return reject('expired');
  if (offer.customerId !== null && offer.customerId !== ctx.customerId) return reject('not_yours');
  if (offer.membersOnly && ctx.customerId === null) return reject('members_only');
  if (offer.firstOrderOnly && !ctx.isFirstOrder) return reject('first_order_only');
  if (subtotal(lines) < offer.minOrderPaise) return reject('min_not_met');

  const eligible = eligibleLines(offer, lines);
  const eligibleSubtotal = subtotal(eligible);
  if (eligible.length === 0) return reject('not_applicable');

  let discount = 0;
  let freeShipping = false;
  switch (offer.kind) {
    case 'percent':
      discount = percentOf(eligibleSubtotal, offer.value);
      break;
    case 'flat':
      discount = Math.min(offer.value, eligibleSubtotal);
      break;
    case 'free_shipping':
      freeShipping = true;
      break;
    case 'buy_n': {
      const qty = sum(eligible.map((l) => l.qty));
      if (offer.buyN === null || qty < offer.buyN) return reject('not_applicable');
      discount = percentOf(eligibleSubtotal, offer.value);
      break;
    }
  }
  if (offer.maxDiscountPaise !== null) discount = Math.min(discount, offer.maxDiscountPaise);
  assertPaise(discount, 'discount');

  const saving = discount + (freeShipping ? ctx.shippingPaise : 0);
  if (saving === 0 && !freeShipping) return reject('not_applicable');
  return { ok: true, offer, discountPaise: discount, freeShipping, savingPaise: saving };
}

export interface OfferSelection {
  /** the single offer applied to the order (FR-OF-06), or null */
  applied: Extract<OfferResult, { ok: true }> | null;
  /** result for the code the customer typed, so the cart can explain a rejection */
  codeResult: OfferResult | null;
  /** true when the typed code was valid but an automatic offer saved more */
  codeBeaten: boolean;
}

/**
 * FR-OF-06: one discount per order — the one that saves the customer the most.
 * Ties go to the code the customer typed, then to the earlier offer in the list.
 */
export function selectBestOffer(
  automaticOffers: readonly Offer[],
  enteredCode: { code: string; offer: Offer | null } | null,
  lines: readonly CartLine[],
  ctx: OfferContext,
): OfferSelection {
  let codeResult: OfferResult | null = null;
  if (enteredCode) {
    codeResult = enteredCode.offer
      ? evaluateOffer(enteredCode.offer, lines, ctx)
      : { ok: false, offer: null, reason: 'not_found' };
  }

  const candidates: Extract<OfferResult, { ok: true }>[] = [];
  if (codeResult?.ok) candidates.push(codeResult);
  for (const o of automaticOffers) {
    if (o.code !== null) continue;
    const r = evaluateOffer(o, lines, ctx);
    if (r.ok) candidates.push(r);
  }

  let applied: Extract<OfferResult, { ok: true }> | null = null;
  for (const c of candidates) {
    if (!applied || c.savingPaise > applied.savingPaise) applied = c;
  }
  const codeBeaten = Boolean(codeResult?.ok && applied && applied.offer.id !== codeResult.offer?.id);
  return { applied, codeResult, codeBeaten };
}

/**
 * Split an order-level discount across lines in proportion to their eligible value
 * (largest-remainder, so the parts always add up exactly). Stored per order item.
 */
export function allocateDiscount(
  discountPaise: Paise,
  lines: readonly CartLine[],
  eligible: readonly CartLine[],
): Map<string, Paise> {
  assertPaise(discountPaise, 'discount');
  const out = new Map<string, Paise>(lines.map((l) => [l.variantId, 0]));
  const base = subtotal(eligible);
  if (discountPaise === 0 || base === 0) return out;

  const parts = eligible.map((l) => {
    const exact = (discountPaise * lineTotal(l)) / base;
    return { id: l.variantId, floor: Math.floor(exact), rem: exact - Math.floor(exact) };
  });
  let left = discountPaise - sum(parts.map((p) => p.floor));
  parts.sort((a, b) => b.rem - a.rem);
  for (const p of parts) {
    const extra = left > 0 ? 1 : 0;
    left -= extra;
    out.set(p.id, p.floor + extra);
  }
  return out;
}
