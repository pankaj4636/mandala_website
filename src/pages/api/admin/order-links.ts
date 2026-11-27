import type { APIRoute } from 'astro';
import { createClient } from '@supabase/supabase-js';
import { PUBLIC_SUPABASE_ANON_KEY, PUBLIC_SUPABASE_URL } from 'astro:env/client';
import { SUPABASE_SERVICE_ROLE_KEY } from 'astro:env/server';
import { requireAdmin } from '@/lib/admin-auth';
import { loadOrderWithToken } from '@/lib/order-view';

export const prerender = false;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });

/** POST /api/admin/order-links {orderId}: invoice and certificate download links for an order (FR-AD-04). */
export const POST: APIRoute = async ({ request }) => {
  if (!PUBLIC_SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) return json({ error: 'Not configured.' }, 503);
  if (!(await requireAdmin(request, PUBLIC_SUPABASE_URL, PUBLIC_SUPABASE_ANON_KEY)))
    return json({ error: 'Not allowed.' }, 403);
  const { orderId } = (await request.json().catch(() => ({}))) as { orderId?: unknown };
  const db = createClient(PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false },
  });
  const found = typeof orderId === 'string' ? await loadOrderWithToken(db, orderId) : null;
  if (!found) return json({ error: 'Order not found.' }, 404);
  const { view, token } = found;
  const t = encodeURIComponent(token);
  const paid = view.status !== 'pending_payment' && view.status !== 'cancelled';
  return json({
    invoice: paid ? `/api/order/${view.id}/invoice.pdf?t=${t}` : null,
    certificates: view.items
      .filter((i) => i.coaSerial)
      .map((i) => ({
        title: i.title,
        url: `/api/order/${view.id}/certificate.pdf?t=${t}&s=${encodeURIComponent(i.coaSerial ?? '')}`,
      })),
  });
};
