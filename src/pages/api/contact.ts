import type { APIRoute } from 'astro';
import { rateGuard } from '@/lib/rate-guard';
import { PUBLIC_CONTACT_EMAIL } from 'astro:env/client';
import { EMAIL_FROM, RESEND_API_KEY, TURNSTILE_SECRET_KEY } from 'astro:env/server';
import { submitContact, type ContactInput } from '@/lib/contact-service';
import { createResendSender } from '@/lib/resend';
import { verifyTurnstile } from '@/lib/turnstile';

export const prerender = false;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });

/** POST /api/contact: emails the artist (FR-CT-02). */
export const POST: APIRoute = async ({ request, clientAddress }) => {
  const limited = await rateGuard('contact', clientAddress);
  if (limited) return limited;
  if (!RESEND_API_KEY || !EMAIL_FROM)
    return json({ error: 'The form is not switched on yet. Please message us on WhatsApp.' }, 503);
  const raw = await request.text();
  if (raw.length > 10_000) return json({ error: 'Message too large.' }, 413);
  let body: ContactInput;
  try {
    body = JSON.parse(raw) as ContactInput;
  } catch {
    return json({ error: 'Invalid request.' }, 400);
  }
  const send = createResendSender(RESEND_API_KEY, EMAIL_FROM, PUBLIC_CONTACT_EMAIL);
  const r = await submitContact(body, {
    verifyHuman: (t) => verifyTurnstile(TURNSTILE_SECRET_KEY, t, clientAddress ?? null),
    send,
    artistEmail: PUBLIC_CONTACT_EMAIL,
  });
  return r.ok ? json({ message: r.message }) : json({ error: r.error }, r.status);
};
