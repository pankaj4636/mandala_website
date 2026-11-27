/**
 * Cart pricing (FR-CO-04, FR-CO-06, NFR-SC-02). The server calls priceCart() at checkout
 * with lines, offers and settings loaded from the database; the result is what gets
 * stored on the order and charged through Razorpay. The browser shows an estimate only.
 */
import { assertPaise, type Paise } from './money';
import {
  allocateDiscount,
  eligibleLines,
  rejectMessage,
  selectBestOffer,
  subtotal as linesSubtotal,
  type CartLine,
  type Offer,
} from './offers';
import { quoteShipping, type ShippingSettings, type SizeBand } from './shipping';

export interface PricedLine extends CartLine {
  sizeBand: SizeBand;
}

export interface PriceCartInput {
  lines: readonly PricedLine[];
  automaticOffers: readonly Offer[];
  enteredCode: { code: string; offer: Offer | null } | null;
  shipping: ShippingSettings;
  now: Date;
  customerId: string | null;
  isFirstOrder: boolean;
}

export interface CartTotals {
  subtotalPaise: Paise;
  discountPaise: Paise;
  shippingPaise: Paise;
  totalPaise: Paise;
  appliedOffer: { id: string; name: string; code: string | null; freeShipping: boolean } | null;
  /** discount per variant, to store on order_items */
  lineDiscounts: Map<string, Paise>;
  /** message for the typed code: rejection reason, or that a better offer was used */
  codeMessage: string | null;
  awayFromFreeShippingPaise: Paise | null;
}

export function priceCart(input: PriceCartInput): CartTotals {
  const { lines } = input;
  for (const l of lines) {
    assertPaise(l.pricePaise, `price of ${l.variantId}`);
    if (!Number.isInteger(l.qty) || l.qty < 1) throw new RangeError(`qty of ${l.variantId} must be ≥ 1`);
    if (l.isOriginal && l.qty !== 1) throw new RangeError('an original can only be bought once');
  }

  const subtotalPaise = linesSubtotal(lines);
  const bands = lines.map((l) => l.sizeBand);
  const baseShipping = quoteShipping(bands, subtotalPaise, input.shipping).shippingPaise;

  const selection = selectBestOffer(input.automaticOffers, input.enteredCode, lines, {
    now: input.now,
    customerId: input.customerId,
    isFirstOrder: input.isFirstOrder,
    shippingPaise: baseShipping,
  });
  const applied = selection.applied;
  const discountPaise = applied?.discountPaise ?? 0;

  const ship = quoteShipping(bands, subtotalPaise - discountPaise, input.shipping, {
    freeShippingOffer: applied?.freeShipping ?? false,
  });

  let codeMessage: string | null = null;
  if (selection.codeResult && !selection.codeResult.ok) {
    codeMessage = rejectMessage(selection.codeResult.reason, selection.codeResult.offer);
  } else if (selection.codeBeaten && applied) {
    codeMessage = `Your code is valid, but “${applied.offer.name}” saves you more, so we’ve applied that instead.`;
  }

  const lineDiscounts = applied
    ? allocateDiscount(discountPaise, lines, eligibleLines(applied.offer, lines))
    : new Map(lines.map((l) => [l.variantId, 0]));

  const totalPaise = subtotalPaise - discountPaise + ship.shippingPaise;
  assertPaise(totalPaise, 'total');

  return {
    subtotalPaise,
    discountPaise,
    shippingPaise: ship.shippingPaise,
    totalPaise,
    appliedOffer: applied
      ? {
          id: applied.offer.id,
          name: applied.offer.name,
          code: applied.offer.code,
          freeShipping: applied.freeShipping,
        }
      : null,
    lineDiscounts,
    codeMessage,
    awayFromFreeShippingPaise: ship.awayFromFreePaise,
  };
}
