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
  createOrder(o: NewOrder): Promise<{ id: string; number: string; accessToken: string }>;
  /** atomic hold on a one-of-one piece (reserve_variant); false if someone else holds it */
  reserve(variantId: string, orderId: string): Promise<boolean>;
  releaseOrder(orderId: string, reason: 'reservation_failed' | 'gateway_failed'): Promise<void>;
  attachRazorpayOrder(orderId: string, razorpayOrderId: string): Promise<void>;
}

export interface PaymentGateway {
  createOrder(req: RazorpayOrderRequest): Promise<{ id: string }>;
}

export interface CheckoutRequest {
  customer: Partial<CheckoutInput>;
  items: { variantId: string; qty: number }[];
}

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

export async function startCheckout(
  req: CheckoutRequest,
  ctx: { repo: CheckoutRepo; gateway: PaymentGateway; customerId: string | null; now: Date },
): Promise<CheckoutResult> {
  const customer = cleanCheckout(req.customer ?? {});
  const fieldErrors = validateCheckout(customer);
  if (!isValid(fieldErrors)) return fail(400, 'Please check the highlighted details.', fieldErrors);

  const items = normaliseItems(req.items);
  if (!items) return fail(400, 'Your cart looks empty or invalid. Please review it and try again.');

  const records = await ctx.repo.loadVariants(items.map((i) => i.variantId));
  const byId = new Map(records.map((r) => [r.variantId, r]));
  const lines: PricedLine[] = [];
  for (const it of items) {
    const rec = byId.get(it.variantId);
    if (!rec || !rec.purchasable)
      return fail(
        409,
        `“${rec?.title ?? 'An item'}” is no longer available. Please remove it from your cart.`,
      );
    if (rec.isOriginal && it.qty !== 1) return fail(400, 'An original can only be bought once.');
    if (rec.stock < it.qty) {
      return fail(
        409,
        rec.stock === 0
          ? `“${rec.title}” (${rec.label}) just sold out.`
          : `Only ${rec.stock} of “${rec.title}” (${rec.label}) left.`,
      );
    }
    lines.push({ ...rec, qty: it.qty });
  }

  const pc = await ctx.repo.loadPricingContext(ctx.customerId);
  const totals = priceCart({
    lines,
    automaticOffers: pc.automaticOffers,
    enteredCode: null,
    shipping: pc.shipping,
    now: ctx.now,
    customerId: ctx.customerId,
    isFirstOrder: pc.isFirstOrder,
  });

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
