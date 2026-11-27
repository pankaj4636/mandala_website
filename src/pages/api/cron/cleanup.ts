import type { APIRoute } from 'astro';
import { createClient } from '@supabase/supabase-js';
import { PUBLIC_SUPABASE_URL } from 'astro:env/client';
import { CRON_SECRET, DEPLOY_HOOK_URL, SUPABASE_SERVICE_ROLE_KEY } from 'astro:env/server';
import { isCronAuthorised } from '@/lib/cron-auth';
import { maybeRebuild } from '@/lib/rebuild';
import { createRebuildStore, fireDeployHook } from '@/lib/rebuild-supabase';

export const prerender = false;

/** POST /api/cron/cleanup: frees expired holds, cancels abandoned unpaid orders (FR-CO-06) and purges accounts deleted over a day ago (FR-AC-09). Called every 5 minutes. */
export const POST: APIRoute = async ({ request }) => {
  if (!isCronAuthorised(request.headers.get('authorization'), CRON_SECRET))
    return new Response('unauthorised', { status: 401 });
  if (!PUBLIC_SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY)
    return new Response('not configured', { status: 503 });
  const db = createClient(PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false },
  });
  const orders = await db.rpc('expire_stale_orders', { p_minutes: 60 });
  const accounts = await db.rpc('purge_deleted_customers', { p_hours: 24 });
  // housekeeping only: a failure here must not mark the whole run failed
  await db.rpc('purge_rate_limits');
  if (orders.error || accounts.error) {
    console.error('cleanup failed', orders.error?.message, accounts.error?.message);
    return new Response('error', { status: 500 });
  }
  // a save that landed inside the 60-second window is picked up here (FR-AD-03)
  const hook = DEPLOY_HOOK_URL;
  const rebuild = hook
    ? await maybeRebuild(createRebuildStore(db), () => fireDeployHook(hook), false)
    : 'unconfigured';
  return Response.json({ cancelledOrders: orders.data, purgedAccounts: accounts.data, rebuild });
};
