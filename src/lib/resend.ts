/** Resend sender (REST, Workers-safe). A failed send throws; callers decide whether that matters. */
import type { Email } from './order-emails';

export type SendEmail = (e: Email & { replyTo?: string }) => Promise<void>;

export function createResendSender(
  apiKey: string,
  from: string,
  replyTo: string,
  fetchFn: typeof fetch = fetch,
): SendEmail {
  return async (e) => {
    const res = await fetchFn('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from,
        to: [e.to],
        reply_to: e.replyTo ?? replyTo,
        subject: e.subject,
        html: e.html,
        text: e.text,
        ...(e.headers ? { headers: e.headers } : {}),
      }),
    });
    if (!res.ok) throw new Error(`Resend ${res.status}`);
  };
}
