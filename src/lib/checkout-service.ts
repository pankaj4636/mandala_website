/**
 * Checkout orchestration (FR-CO-04..07, NFR-SC-02). All I/O goes through the injected `repo` and
 * `gateway`, so the rules are tested without a database or Razorpay. The browser sends only variant
 * ids and quantities; prices, stock, shipping and offers are read here, never trusted from the client.
 */
import {
  cleanCheckout,
  isValid,
  validateCheckout,
  type CheckoutErrors,
  type CheckoutInput,
} from './checkout-form';
import type { Paise } from './money';
import type { Offer } from './offers';
import { priceCart, type CartTotals, type PricedLine } from './pricing';
import { buildRazorpayOrder, type RazorpayOrderRequest } from './razorpay';
import type { ShippingSettings } from './shipping';

export const MAX_LINES = 20;
export const MAX_QTY = 10;

export interface VariantRecord extends PricedLine {
  title: string;
  label: string;
  stock: number;
  /** published and not archived/sold */
  purchasable: boolean;
}

export interface NewOrder {
  customer: CheckoutInput;
  customerId: string | null;
  totals: CartTotals;
  lines: readonly (VariantRecord & { discountPaise: Paise })[];
}

export interface CheckoutRepo {
  loadVariants(ids: readonly string[]): Promise<VariantRecord[]>;
  loadPricingContext(
    customerId: string | null,
  ): Promise<{ automaticOffers: Offer[]; shipping: ShippingSettings; isFirstOrder: boolean }>;
  /** the offer behind a typed discount code, or null if there is none */
  findOfferByCode(code: string): Promise<Offer | null>;
  createOrder(o: NewOrder): Promise<{ id: string; number: string; accessToken: string }>;
  /** counts the offer against its limits (reserve_offer_use); null on success, else a reject reason */
  reserveOfferUse(
    offerId: string,
    orderId: string,
    email: string,
    customerId: string | null,
  ): Promise<string | null>;
  /** atomic hold on a one-of-one piece (reserve_variant); false if someone else holds it */
  reserve(variantId: string, orderId: string): Promise<boolean>;
  releaseOrder(
    orderId: string,
    reason: 'reservation_failed' | 'gateway_failed' | 'offer_rejected',
  ): Promise<void>;
  attachRazorpayOrder(orderId: string, razorpayOrderId: string): Promise<void>;
}

export interface PaymentGateway {
  createOrder(req: RazorpayOrderRequest): Promise<{ id: string }>;
}

export interface CheckoutRequest {
  customer: Partial<CheckoutInput>;
  items: { variantId: string; qty: number }[];
  /** optional discount code typed by the customer */
  code?: string;
}

export interface QuoteRequest {
  items: { variantId: string; qty: number }[];
  code?: string;
}

export type QuoteResult =
  | {
      ok: true;
      subtotalPaise: Paise;
      discountPaise: Paise;
      shippingPaise: Paise;
      totalPaise: Paise;
      offerName: string | null;
      codeMessage: string | null;
      awayFromFreeShippingPaise: Paise | null;
    }
  | { ok: false; status: 400 | 409; error: string };

export type CheckoutResult =
  | {
      ok: true;
      orderId: string;
      orderNumber: string;
      accessToken: string;
      razorpayOrderId: string;
      totalPaise: Paise;
    }
  | { ok: false; status: 400 | 409 | 502; error: string; fieldErrors?: CheckoutErrors };

const fail = (status: 400 | 409 | 502, error: string, fieldErrors?: CheckoutErrors): CheckoutResult => ({
  ok: false,
  status,
  error,
  ...(fieldErrors ? { fieldErrors } : {}),
});

/** Merges duplicate variants and rejects malformed lines. Returns null when the cart is unusable. */
export function normaliseItems(items: unknown): { variantId: string; qty: number }[] | null {
  if (!Array.isArray(items) || items.length === 0 || items.length > MAX_LINES) return null;
  const merged = new Map<string, number>();
  for (const it of items) {
    const v = (it as { variantId?: unknown })?.variantId;
    const q = (it as { qty?: unknown })?.qty;
    if (typeof v !== 'string' || !v || typeof q !== 'number' || !Number.isInteger(q) || q < 1) return null;
    merged.set(v, (merged.get(v) ?? 0) + q);
  }
  return [...merged].map(([variantId, qty]) => ({ variantId, qty: Math.min(qty, MAX_QTY) }));
}

const cleanCode = (c: unknown): string | null => {
  if (typeof c !== 'string') return null;
  const t = c.trim().toUpperCase();
  return t.length >= 4 && t.length <= 40 ? t : null;
};

interface Priced {
  lines: PricedLine[];
  byId: Map<string, VariantRecord>;
  totals: CartTotals;
}

/** Shared by quote and checkout: loads variants, checks stock, and prices with the server's data. */
async function priceRequest(
  rawItems: unknown,
  rawCode: unknown,
  ctx: { repo: CheckoutRepo; customerId: string | null; now: Date },
): Promise<{ ok: true; priced: Priced } | { ok: false; status: 400 | 409; error: string }> {
  const items = normaliseItems(rawItems);
  if (!items)
    return {
      ok: false,
      status: 400,
      error: 'Your cart looks empty or invalid. Please review it and try again.',
    };

  const records = await ctx.repo.loadVariants(items.map((i) => i.variantId));
  const byId = new Map(records.map((r) => [r.variantId, r]));
  const lines: PricedLine[] = [];
  for (const it of items) {
    const rec = byId.get(it.variantId);
    if (!rec || !rec.purchasable)
      return {
        ok: false,
        status: 409,
        error: `“${rec?.title ?? 'An item'}” is no longer available. Please remove it from your cart.`,
      };
    if (rec.isOriginal && it.qty !== 1)
      return { ok: false, status: 400, error: 'An original can only be bought once.' };
    if (rec.stock < it.qty) {
      return {
        ok: false,
        status: 409,
        error:
          rec.stock === 0
            ? `“${rec.title}” (${rec.label}) just sold out.`
            : `Only ${rec.stock} of “${rec.title}” (${rec.label}) left.`,
      };
    }
    lines.push({ ...rec, qty: it.qty });
  }

  const code = cleanCode(rawCode);
  const entered = code ? { code, offer: await ctx.repo.findOfferByCode(code) } : null;
  const pc = await ctx.repo.loadPricingContext(ctx.customerId);
  const totals = priceCart({
    lines,
    automaticOffers: pc.automaticOffers,
    enteredCode: entered,
    shipping: pc.shipping,
    now: ctx.now,
    customerId: ctx.customerId,
    isFirstOrder: pc.isFirstOrder,
  });
  return { ok: true, priced: { lines, byId, totals } };
}

/** Price preview for the cart and checkout: creates nothing, holds nothing (FR-OF-03, FR-OF-08). */
export async function quoteCheckout(
  req: QuoteRequest,
  ctx: { repo: CheckoutRepo; customerId: string | null; now: Date },
): Promise<QuoteResult> {
  const r = await priceRequest(req.items, req.code, ctx);
  if (!r.ok) return r;
  const t = r.priced.totals;
  return {
    ok: true,
    subtotalPaise: t.subtotalPaise,
    discountPaise: t.discountPaise,
    shippingPaise: t.shippingPaise,
    totalPaise: t.totalPaise,
    offerName: t.appliedOffer?.name ?? null,
    codeMessage: t.codeMessage,
    awayFromFreeShippingPaise: t.awayFromFreeShippingPaise,
  };
}

export async function startCheckout(
  req: CheckoutRequest,
  ctx: { repo: CheckoutRepo; gateway: PaymentGateway; customerId: string | null; now: Date },
): Promise<CheckoutResult> {
  const customer = cleanCheckout(req.customer ?? {});
  const fieldErrors = validateCheckout(customer);
  if (!isValid(fieldErrors)) return fail(400, 'Please check the highlighted details.', fieldErrors);

  const r = await priceRequest(req.items, req.code, ctx);
  if (!r.ok) return fail(r.status, r.error);
  const { lines, byId, totals } = r.priced;

  const order = await ctx.repo.createOrder({
    customer,
    customerId: ctx.customerId,
    totals,
    lines: lines.map((l) => ({
      ...(byId.get(l.variantId) as VariantRecord),
      qty: l.qty,
      discountPaise: totals.lineDiscounts.get(l.variantId) ?? 0,
    })),
  });

  if (totals.appliedOffer) {
    const reason = await ctx.repo.reserveOfferUse(
      totals.appliedOffer.id,
      order.id,
      customer.email,
      ctx.customerId,
    );
    if (reason) {
      await ctx.repo.releaseOrder(order.id, 'offer_rejected');
      return fail(
        409,
        'That offer is no longer available, so your total has changed. Please review your order and try again.',
      );
    }
  }

  for (const l of lines.filter((x) => x.isOriginal)) {
    if (!(await ctx.repo.reserve(l.variantId, order.id))) {
      await ctx.repo.releaseOrder(order.id, 'reservation_failed');
      return fail(
        409,
        `Someone else is checking out “${byId.get(l.variantId)?.title ?? 'this piece'}” right now. Please try again in a few minutes.`,
      );
    }
  }

  let rzp: { id: string };
  try {
    rzp = await ctx.gateway.createOrder(buildRazorpayOrder(totals.totalPaise, order.number, order.id));
  } catch {
    await ctx.repo.releaseOrder(order.id, 'gateway_failed');
    return fail(502, 'We could not reach the payment provider. You have not been charged. Please try again.');
  }
  await ctx.repo.attachRazorpayOrder(order.id, rzp.id);

  return {
    ok: true,
    orderId: order.id,
    orderNumber: order.number,
    accessToken: order.accessToken,
    razorpayOrderId: rzp.id,
    totalPaise: totals.totalPaise,
  };
}
