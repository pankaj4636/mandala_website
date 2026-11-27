import type { APIRoute } from 'astro';
import { rateGuard } from '@/lib/rate-guard';
import { createClient } from '@supabase/supabase-js';
import {
  PUBLIC_CLOUDINARY_CLOUD_NAME,
  PUBLIC_CONTACT_EMAIL,
  PUBLIC_SUPABASE_URL,
  PUBLIC_WHATSAPP_NUMBER,
} from 'astro:env/client';
import {
  EMAIL_FROM,
  RESEND_API_KEY,
  SUPABASE_SERVICE_ROLE_KEY,
  TURNSTILE_SECRET_KEY,
} from 'astro:env/server';
import { createCommissionRepo } from '@/lib/campaign-supabase';
import { submitCommission, type CommissionInput } from '@/lib/commission-service';
import { createResendSender } from '@/lib/resend';
import { verifyTurnstile } from '@/lib/turnstile';

export const prerender = false;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });

/** POST /api/commission: saves a commission request and emails the artist (FR-CM-03, FR-CM-04). */
export const POST: APIRoute = async ({ request, clientAddress }) => {
  const limited = await rateGuard('commission', clientAddress);
  if (limited) return limited;
  if (!PUBLIC_SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY || !RESEND_API_KEY || !EMAIL_FROM)
    return json({ error: 'Requests are not switched on yet. Please message us on WhatsApp.' }, 503);
  const raw = await request.text();
  if (raw.length > 20_000) return json({ error: 'Request too large.' }, 413);
  let body: CommissionInput;
  try {
    body = JSON.parse(raw) as CommissionInput;
  } catch {
    return json({ error: 'Invalid request.' }, 400);
  }
  const db = createClient(PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false },
  });
  const r = await submitCommission(body, {
    repo: createCommissionRepo(db),
    verifyHuman: (t) => verifyTurnstile(TURNSTILE_SECRET_KEY, t, clientAddress ?? null),
    send: createResendSender(RESEND_API_KEY, EMAIL_FROM, PUBLIC_CONTACT_EMAIL),
    artistEmail: PUBLIC_CONTACT_EMAIL,
    whatsappNumber: PUBLIC_WHATSAPP_NUMBER,
    uploadPrefix: `https://res.cloudinary.com/${PUBLIC_CLOUDINARY_CLOUD_NAME ?? ''}/`,
  });
  return r.ok
    ? json({ ref: r.ref, whatsappUrl: r.whatsappUrl })
    : json({ error: r.error, field: r.field }, r.status);
};
