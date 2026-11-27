/**
 * Supabase implementation of the checkout repository, plus the Razorpay REST gateway.
 * Server only: uses the service-role key, which bypasses row-level security (NFR-SC-05).
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import type { CheckoutRepo, PaymentGateway, VariantRecord } from './checkout-service';
import type { Offer } from './offers';
import type { OrderSnapshot } from './order-state';
import type { NotifyRepo } from './notify-service';
import type { SubscriberRepo } from './unsubscribe-service';
import type { PaymentRepo } from './payment-service';
import type { RazorpayOrderRequest } from './razorpay';
import type { ShippingSettings } from './shipping';

const must = <T>(res: { data: T; error: { message: string } | null }, what: string): NonNullable<T> => {
  if (res.error || res.data === null || res.data === undefined)
    throw new Error(`${what}: ${res.error?.message ?? 'no data'}`);
  return res.data as NonNullable<T>;
};

interface VariantRow {
  id: string;
  label: string;
  price_paise: number;
  stock: number;
  size_band: 'S' | 'M' | 'L';
  is_original: boolean;
  artwork: { id: string; title: string; status: string; series_id: string | null };
}

interface OfferRow {
  id: string;
  name: string;
  code: string | null;
  kind: Offer['kind'];
  value: number;
  buy_n: number | null;
  max_discount_paise: number | null;
  min_order_paise: number;
  scope: Offer['scope'];
  scope_ids: string[];
  include_originals: boolean;
  first_order_only: boolean;
  members_only: boolean;
  customer_id: string | null;
  starts_at: string | null;
  ends_at: string | null;
  active: boolean;
}

export const toOffer = (o: OfferRow): Offer => ({
  id: o.id,
  name: o.name,
  code: o.code,
  kind: o.kind,
  value: o.value,
  buyN: o.buy_n,
  maxDiscountPaise: o.max_discount_paise,
  minOrderPaise: o.min_order_paise,
  scope: o.scope,
  scopeIds: o.scope_ids,
  includeOriginals: o.include_originals,
  firstOrderOnly: o.first_order_only,
  membersOnly: o.members_only,
  customerId: o.customer_id,
  startsAt: o.starts_at ? new Date(o.starts_at) : null,
  endsAt: o.ends_at ? new Date(o.ends_at) : null,
  active: o.active,
});

export function createCheckoutRepo(db: SupabaseClient): CheckoutRepo {
  return {
    async loadVariants(ids) {
      const rows = must(
        await db
          .from('variants')
          .select(
            'id,label,price_paise,stock,size_band,is_original,artwork:artworks!inner(id,title,status,series_id)',
          )
          .in('id', [...ids]),
        'load variants',
      ) as unknown as VariantRow[];
      const artworkIds = [...new Set(rows.map((r) => r.artwork.id))];
      const cols = artworkIds.length
        ? must(
            await db.from('collections').select('id,artwork_ids').overlaps('artwork_ids', artworkIds),
            'load collections',
          )
        : [];
      return rows.map<VariantRecord>((r) => ({
        variantId: r.id,
        artworkId: r.artwork.id,
        seriesId: r.artwork.series_id,
        collectionIds: cols
          .filter((c) => (c.artwork_ids as string[]).includes(r.artwork.id))
          .map((c) => c.id as string),
        isOriginal: r.is_original,
        pricePaise: r.price_paise,
        qty: 1,
        sizeBand: r.size_band,
        title: r.artwork.title,
        label: r.label,
        stock: r.stock,
        purchasable: r.artwork.status === 'published',
      }));
    },

    async loadPricingContext(customerId) {
      const settings = must(
        await db.from('settings').select('value').eq('key', 'shipping').single(),
        'load shipping',
      );
      const offers = must(
        await db.from('offers').select('*').eq('active', true).is('code', null),
        'load offers',
      ) as unknown as OfferRow[];
      let isFirstOrder = true;
      if (customerId) {
        const { count } = await db
          .from('orders')
          .select('id', { count: 'exact', head: true })
          .eq('customer_id', customerId)
          .neq('status', 'pending_payment')
          .neq('status', 'cancelled');
        isFirstOrder = (count ?? 0) === 0;
      }
      return {
        automaticOffers: offers.map(toOffer),
        shipping: settings.value as ShippingSettings,
        isFirstOrder,
      };
    },

    async findOfferByCode(code) {
      const { data, error } = await db.from('offers').select('*').eq('code', code).maybeSingle();
      if (error) throw new Error(`find offer: ${error.message}`);
      return data ? toOffer(data as unknown as OfferRow) : null;
    },

    async reserveOfferUse(offerId, orderId, email, customerId) {
      const { data, error } = await db.rpc('reserve_offer_use', {
        p_offer_id: offerId,
        p_order_id: orderId,
        p_email: email,
        p_customer_id: customerId,
      });
      if (error) throw new Error(`reserve offer: ${error.message}`);
      return typeof data === 'string' ? data : null;
    },

    async createOrder(o) {
      const order = must(
        await db
          .from('orders')
          .insert({
            customer_id: o.customerId,
            buyer_name: o.customer.name,
            email: o.customer.email,
            phone: o.customer.phone,
            shipping_address: {
              line1: o.customer.line1,
              line2: o.customer.line2 || null,
              city: o.customer.city,
              state: o.customer.state,
              pincode: o.customer.pincode,
            },
            gift_note: o.customer.giftNote || null,
            subtotal_paise: o.totals.subtotalPaise,
            shipping_paise: o.totals.shippingPaise,
            discount_paise: o.totals.discountPaise,
            total_paise: o.totals.totalPaise,
            offer_id: o.totals.appliedOffer?.id ?? null,
          })
          .select('id,number,access_token')
          .single(),
        'create order',
      );
      const items = o.lines.map((l) => ({
        order_id: order.id,
        variant_id: l.variantId,
        title_snapshot: `${l.title} — ${l.label}`,
        price_paise: l.pricePaise,
        discount_paise: l.discountPaise,
        qty: l.qty,
      }));
      const ins = await db.from('order_items').insert(items);
      if (ins.error) {
        await db.from('orders').delete().eq('id', order.id);
        throw new Error(`create order items: ${ins.error.message}`);
      }
      return {
        id: order.id as string,
        number: order.number as string,
        accessToken: order.access_token as string,
      };
    },

    async reserve(variantId, orderId) {
      const { data, error } = await db.rpc('reserve_variant', {
        p_variant_id: variantId,
        p_order_id: orderId,
      });
      if (error) throw new Error(`reserve: ${error.message}`);
      return data === true;
    },

    async releaseOrder(orderId) {
      await db.from('reservations').delete().eq('order_id', orderId);
      await db
        .from('orders')
        .update({ status: 'cancelled', cancelled_at: new Date().toISOString() })
        .eq('id', orderId)
        .eq('status', 'pending_payment');
    },

    async attachRazorpayOrder(orderId, razorpayOrderId) {
      const { error } = await db
        .from('orders')
        .update({ razorpay_order_id: razorpayOrderId })
        .eq('id', orderId);
      if (error) throw new Error(`attach razorpay order: ${error.message}`);
    },
  };
}

export function createRazorpayGateway(
  keyId: string,
  keySecret: string,
  fetchFn: typeof fetch = fetch,
): PaymentGateway {
  const auth = `Basic ${btoa(`${keyId}:${keySecret}`)}`;
  return {
    async createOrder(req: RazorpayOrderRequest) {
      const res = await fetchFn('https://api.razorpay.com/v1/orders', {
        method: 'POST',
        headers: { Authorization: auth, 'Content-Type': 'application/json' },
        body: JSON.stringify(req),
      });
      if (!res.ok) throw new Error(`Razorpay ${res.status}`);
      const body = (await res.json()) as { id?: unknown };
      if (typeof body.id !== 'string') throw new Error('Razorpay returned no order id');
      return { id: body.id };
    },
  };
}

/** Payment-side repository used by the webhook (service-role client). */
export function createPaymentRepo(
  db: SupabaseClient,
  onPaid: (orderId: string) => Promise<void> = async () => undefined,
): PaymentRepo {
  return {
    async findOrderByRazorpayId(razorpayOrderId) {
      const { data, error } = await db
        .from('orders')
        .select('id,status,total_paise,razorpay_order_id,razorpay_payment_id')
        .eq('razorpay_order_id', razorpayOrderId)
        .maybeSingle();
      if (error) throw new Error(`find order: ${error.message}`);
      if (!data) return null;
      return {
        id: data.id as string,
        status: data.status as OrderSnapshot['status'],
        totalPaise: data.total_paise as number,
        razorpayOrderId: data.razorpay_order_id as string | null,
        razorpayPaymentId: data.razorpay_payment_id as string | null,
      };
    },
    async markPaid(orderId, paymentId, method) {
      const { data, error } = await db.rpc('mark_order_paid', {
        p_order_id: orderId,
        p_payment_id: paymentId,
        p_method: method,
      });
      if (error) throw new Error(`mark paid: ${error.message}`);
      return String(data);
    },
    async recordFailure(orderId, paymentId, reason) {
      console.warn('payment failed', { orderId, paymentId, reason });
    },
    async flagForReview(orderId, kind, detail) {
      // surfaced to the artist in the admin panel (Week 7); logged now so it is never silent
      console.error(`ORDER NEEDS REVIEW: ${kind}`, { orderId, ...detail });
    },
    onPaid,
  };
}

/** Notify-me repository (service-role client). Inserts are de-duplicated per person and target. */
export function createNotifyRepo(db: SupabaseClient): NotifyRepo {
  return {
    async findVariant(variantId) {
      const { data, error } = await db
        .from('variants')
        .select('stock,artwork_id,artwork:artworks!inner(status)')
        .eq('id', variantId)
        .maybeSingle();
      if (error) throw new Error(`notify variant: ${error.message}`);
      if (!data) return null;
      const art = data.artwork as unknown as { status: string };
      if (art.status !== 'published' && art.status !== 'sold') return null;
      return { artworkId: data.artwork_id as string, unavailable: (data.stock as number) < 1 };
    },
    async findArtwork(artworkId) {
      const { data, error } = await db.from('artworks').select('status').eq('id', artworkId).maybeSingle();
      if (error) throw new Error(`notify artwork: ${error.message}`);
      if (!data || (data.status !== 'published' && data.status !== 'sold')) return null;
      return { unavailable: data.status === 'sold' };
    },
    async addAlert(a) {
      let q = db
        .from('stock_alerts')
        .select('id')
        .eq('email', a.email)
        .eq('kind', a.kind)
        .is('notified_at', null);
      q = a.variantId
        ? q.eq('variant_id', a.variantId)
        : q.eq('artwork_id', a.artworkId as string).is('variant_id', null);
      const existing = await q.limit(1);
      if (existing.error) throw new Error(`notify lookup: ${existing.error.message}`);
      if ((existing.data ?? []).length > 0) return false;
      const { error } = await db
        .from('stock_alerts')
        .insert({ email: a.email, kind: a.kind, artwork_id: a.artworkId, variant_id: a.variantId });
      if (error) throw new Error(`notify insert: ${error.message}`);
      return true;
    },
  };
}

/** Subscriber repository for unsubscribe links (service-role client). */
export function createSubscriberRepo(db: SupabaseClient): SubscriberRepo {
  return {
    async unsubscribe(id) {
      // the database trigger switches every marketing flag off and keeps it off (NFR-PR-06)
      const { error } = await db
        .from('email_subscribers')
        .update({ unsubscribed_at: new Date().toISOString() })
        .eq('id', id)
        .is('unsubscribed_at', null);
      if (error) throw new Error(`unsubscribe: ${error.message}`);
    },
    async getPrefs(id) {
      const { data, error } = await db
        .from('email_subscribers')
        .select('new_artworks,offers,newsletter')
        .eq('id', id)
        .maybeSingle();
      if (error) throw new Error(`prefs: ${error.message}`);
      return data as { new_artworks: boolean; offers: boolean; newsletter: boolean } | null;
    },
    async turnOff(id, switches) {
      const patch = Object.fromEntries(switches.map((s) => [s, false]));
      const { error } = await db.from('email_subscribers').update(patch).eq('id', id);
      if (error) throw new Error(`turn off: ${error.message}`);
    },
  };
}
