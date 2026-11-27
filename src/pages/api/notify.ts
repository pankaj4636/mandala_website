import type { APIRoute } from 'astro';
import { reportError } from '@/lib/error-report';
import { rateGuard } from '@/lib/rate-guard';
import { createClient } from '@supabase/supabase-js';
import { PUBLIC_SUPABASE_URL } from 'astro:env/client';
import { SENTRY_DSN, SUPABASE_SERVICE_ROLE_KEY } from 'astro:env/server';
import { createNotifyRepo } from '@/lib/checkout-supabase';
import { requestNotify, type NotifyRequest } from '@/lib/notify-service';

export const prerender = false;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });

/** POST /api/notify: back-in-stock and similar-pieces requests (FR-AC-06). */
export const POST: APIRoute = async ({ request, clientAddress }) => {
  const limited = await rateGuard('notify', clientAddress);
  if (limited) return limited;
  if (!PUBLIC_SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY)
    return json({ error: 'Alerts are not switched on yet. Message us on WhatsApp instead.' }, 503);
  const raw = await request.text();
  if (raw.length > 5_000) return json({ error: 'Request too large.' }, 413);
  let body: NotifyRequest;
  try {
    body = JSON.parse(raw) as NotifyRequest;
  } catch {
    return json({ error: 'Invalid request.' }, 400);
  }
  const db = createClient(PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false },
  });
  try {
    const r = await requestNotify(body, createNotifyRepo(db));
    return r.ok ? json({ message: r.message }) : json({ error: r.error }, r.status);
  } catch (err) {
    await reportError(SENTRY_DSN, 'notify', err);
    return json({ error: 'Something went wrong. Please try again.' }, 500);
  }
};
