/** Guest-safe order lookup for /pay and /order pages: id + access token must both match (FR-OR-04). */
import type { SupabaseClient } from '@supabase/supabase-js';
import { safeEqual } from './razorpay';
import type { OrderStatus } from './order-state';

export interface OrderView {
  id: string;
  number: string;
  status: OrderStatus;
  buyerName: string;
  email: string;
  totalPaise: number;
  subtotalPaise: number;
  shippingPaise: number;
  discountPaise: number;
  razorpayOrderId: string | null;
  courier: string | null;
  trackingNo: string | null;
  items: { title: string; qty: number; pricePaise: number; coaSerial: string | null }[];
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function loadOrderForGuest(
  db: SupabaseClient,
  id: string,
  token: string | null,
): Promise<OrderView | null> {
  if (!UUID.test(id) || !token || token.length < 32) return null;
  const { data: o } = await db
    .from('orders')
    .select(
      'id,number,status,buyer_name,email,total_paise,subtotal_paise,shipping_paise,discount_paise,razorpay_order_id,courier,tracking_no,access_token',
    )
    .eq('id', id)
    .maybeSingle();
  if (!o || !safeEqual(String(o.access_token), token)) return null;
  const { data: items } = await db
    .from('order_items')
    .select('title_snapshot,qty,price_paise,coa_serial')
    .eq('order_id', id);
  return {
    id: o.id,
    number: o.number,
    status: o.status as OrderStatus,
    buyerName: o.buyer_name,
    email: o.email,
    totalPaise: o.total_paise,
    subtotalPaise: o.subtotal_paise,
    shippingPaise: o.shipping_paise,
    discountPaise: o.discount_paise,
    razorpayOrderId: o.razorpay_order_id,
    courier: o.courier,
    trackingNo: o.tracking_no,
    items: (items ?? []).map((i) => ({
      title: i.title_snapshot,
      qty: i.qty,
      pricePaise: i.price_paise,
      coaSerial: i.coa_serial,
    })),
  };
}
