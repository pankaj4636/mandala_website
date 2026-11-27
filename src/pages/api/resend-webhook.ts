import type { APIRoute } from 'astro';
import { createClient } from '@supabase/supabase-js';
import { PUBLIC_SUPABASE_URL } from 'astro:env/client';
import { RESEND_WEBHOOK_SECRET, SUPABASE_SERVICE_ROLE_KEY } from 'astro:env/server';
import { parseMailEvent, verifySvix } from '@/lib/resend-webhook';

export const prerender = false;

/** POST /api/resend-webhook: bounces and complaints suppress that address from all marketing mail. */
export const POST: APIRoute = async ({ request }) => {
  if (!RESEND_WEBHOOK_SECRET || !PUBLIC_SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY)
    return new Response('not configured', { status: 503 });
  const body = await request.text();
  const ok = await verifySvix(
    RESEND_WEBHOOK_SECRET,
    {
      id: request.headers.get('svix-id'),
      timestamp: request.headers.get('svix-timestamp'),
      signature: request.headers.get('svix-signature'),
    },
    body,
  );
  if (!ok) return new Response('bad signature', { status: 401 });
  let event;
  try {
    event = parseMailEvent(JSON.parse(body));
  } catch {
    return new Response('bad body', { status: 400 });
  }
  const db = createClient(PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false },
  });
  if (event.kind === 'track') {
    const { error } = await db.rpc('record_email_event', {
      p_message_id: event.messageId,
      p_event: event.event,
    });
    if (error) return new Response('error', { status: 500 });
  }
  if (event.kind === 'suppress') {
    if (event.messageId)
      await db.rpc('record_email_event', {
        p_message_id: event.messageId,
        p_event: event.reason === 'bounce' ? 'bounced' : 'complained',
      });
    const { error } = await db
      .from('email_subscribers')
      .update({ suppressed_reason: event.reason })
      .eq('email', event.email)
      .is('suppressed_reason', null);
    if (error) return new Response('error', { status: 500 }); // Resend retries
  }
  return new Response('ok');
};
