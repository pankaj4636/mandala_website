import type { APIRoute } from 'astro';
import { reportError } from '@/lib/error-report';
import { createClient } from '@supabase/supabase-js';
import { PUBLIC_RAZORPAY_KEY_ID, PUBLIC_SUPABASE_URL } from 'astro:env/client';
import { CRON_SECRET, RAZORPAY_KEY_SECRET, SENTRY_DSN, SUPABASE_SERVICE_ROLE_KEY } from 'astro:env/server';
import { createReconcileStore } from '@/lib/campaign-supabase';
import { isCronAuthorised } from '@/lib/cron-auth';
import { fetchRazorpayPayments, runReconciliation } from '@/lib/reconcile-service';

export const prerender = false;

/** POST /api/cron/reconcile: nightly comparison of Razorpay payments with orders (NFR-RL-04). */
export const POST: APIRoute = async ({ request }) => {
  if (!isCronAuthorised(request.headers.get('authorization'), CRON_SECRET))
    return new Response('unauthorised', { status: 401 });
  if (!PUBLIC_SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY || !PUBLIC_RAZORPAY_KEY_ID || !RAZORPAY_KEY_SECRET)
    return new Response('not configured', { status: 503 });
  const db = createClient(PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false },
  });
  const keyId = PUBLIC_RAZORPAY_KEY_ID;
  const keySecret = RAZORPAY_KEY_SECRET;
  try {
    const r = await runReconciliation({
      fetchPayments: (from, to) => fetchRazorpayPayments(keyId, keySecret, from, to),
      ...createReconcileStore(db),
    });
    return Response.json(r);
  } catch (e) {
    await reportError(SENTRY_DSN, 'cron/reconcile', e);
    return new Response('error', { status: 500 });
  }
};
