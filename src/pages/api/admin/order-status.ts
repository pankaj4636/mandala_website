import type { APIRoute } from 'astro';
import { createClient } from '@supabase/supabase-js';
import {
  PUBLIC_CONTACT_EMAIL,
  PUBLIC_SITE_NAME,
  PUBLIC_SUPABASE_ANON_KEY,
  PUBLIC_SUPABASE_URL,
} from 'astro:env/client';
import { EMAIL_FROM, RESEND_API_KEY, SUPABASE_SERVICE_ROLE_KEY } from 'astro:env/server';
import { requireAdmin } from '@/lib/admin-auth';
import { planStatusChange, type StatusChange } from '@/lib/admin-orders';
import { loadOrderWithToken } from '@/lib/order-view';
import { shippedNotice } from '@/lib/order-emails';
import type { OrderStatus } from '@/lib/order-state';
import { createResendSender } from '@/lib/resend';

export const prerender = false;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });

/** POST /api/admin/order-status {orderId, to, courier?, trackingNo?}: admin moves an order along (FR-AD-04). */
export const POST: APIRoute = async ({ request, site }) => {
  if (!PUBLIC_SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) return json({ error: 'Not configured.' }, 503);
  if (!(await requireAdmin(request, PUBLIC_SUPABASE_URL, PUBLIC_SUPABASE_ANON_KEY)))
    return json({ error: 'Not allowed.' }, 403);
  let body: StatusChange & { orderId?: unknown };
  try {
    body = (await request.json()) as StatusChange & { orderId?: unknown };
  } catch {
    return json({ error: 'Invalid request.' }, 400);
  }
  const orderId = typeof body.orderId === 'string' ? body.orderId : '';
  const db = createClient(PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false },
  });
  const found = await loadOrderWithToken(db, orderId);
  if (!found) return json({ error: 'Order not found.' }, 404);
  const plan = planStatusChange(found.view.status, body);
  if (!plan.ok) return json({ error: plan.error }, 400);

  // the status in the filter stops two admins (or a webhook) racing each other
  const { data, error } = await db
    .from('orders')
    .update(plan.patch)
    .eq('id', orderId)
    .eq('status', found.view.status)
    .select('id');
  if (error) return json({ error: 'Could not save the change.' }, 500);
  if (!data || data.length === 0)
    return json({ error: 'The order changed while you were editing. Reload and try again.' }, 409);

  let emailed = false;
  if (plan.sendShippedEmail && RESEND_API_KEY && EMAIL_FROM) {
    const refreshed = await loadOrderWithToken(db, orderId);
    if (refreshed) {
      try {
        await createResendSender(
          RESEND_API_KEY,
          EMAIL_FROM,
          PUBLIC_CONTACT_EMAIL,
        )(
          shippedNotice(refreshed.view, refreshed.token, {
            siteName: PUBLIC_SITE_NAME,
            siteUrl: (site ?? new URL('https://example.com')).toString(),
            artistEmail: PUBLIC_CONTACT_EMAIL,
            dispatchDays: 3,
          }),
        );
        emailed = true;
      } catch {
        console.error('shipped email failed', found.view.number);
      }
    }
  }
  return json({ status: plan.patch['status'] as OrderStatus, emailed });
};
