/**
 * Contact form (FR-CT-02, FR-CT-03). Spam protection: honeypot plus Turnstile. The message is emailed to the
 * artist with Reply-To set to the sender, so answering is one click. Nothing is stored, which keeps personal data minimal.
 */
import { isEmail } from './account';
import { normalisePhone } from './checkout-form';
import { escapeHtml, type Email } from './order-emails';

export interface ContactInput {
  name?: unknown;
  email?: unknown;
  phone?: unknown;
  message?: unknown;
  /** honeypot: real people leave it empty */
  website?: unknown;
  turnstileToken?: unknown;
}

export type ContactResult =
  { ok: true; message: string } | { ok: false; status: 400 | 403 | 502; error: string };

const str = (v: unknown, max: number): string => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const THANKS = 'Thank you. Your message is on its way and we will reply soon.';

export function contactEmail(
  c: { name: string; email: string; phone: string; message: string },
  to: string,
): Email & { replyTo: string } {
  return {
    to,
    replyTo: c.email,
    subject: `Website message from ${c.name}`,
    html: `<p><strong>${escapeHtml(c.name)}</strong> &lt;${escapeHtml(c.email)}&gt;${c.phone ? ` · ${escapeHtml(c.phone)}` : ''}</p><p style="white-space:pre-wrap">${escapeHtml(c.message)}</p>`,
    text: `${c.name} <${c.email}>${c.phone ? ` · ${c.phone}` : ''}\n\n${c.message}`,
  };
}

export async function submitContact(
  input: ContactInput,
  deps: {
    verifyHuman: (token: unknown) => Promise<boolean>;
    send: (e: Email & { replyTo: string }) => Promise<unknown>;
    artistEmail: string;
  },
): Promise<ContactResult> {
  // a filled honeypot gets the friendly answer and nothing is sent
  if (str(input.website, 100)) return { ok: true, message: THANKS };
  const name = str(input.name, 100);
  const email = str(input.email, 254).toLowerCase();
  const phoneRaw = str(input.phone, 20);
  const phone = phoneRaw ? normalisePhone(phoneRaw) : '';
  const message = str(input.message, 2000);
  if (name.length < 2) return { ok: false, status: 400, error: 'Please enter your name.' };
  if (!isEmail(email)) return { ok: false, status: 400, error: 'Enter a valid email address.' };
  if (phone && !/^\+?[0-9]{10,15}$/.test(phone))
    return { ok: false, status: 400, error: 'Enter a valid phone number, or leave it empty.' };
  if (message.length < 10)
    return { ok: false, status: 400, error: 'Please write a little more so we can help.' };
  if (!(await deps.verifyHuman(input.turnstileToken)))
    return { ok: false, status: 403, error: 'We could not confirm you are human. Please try again.' };
  try {
    await deps.send(contactEmail({ name, email, phone, message }, deps.artistEmail));
  } catch {
    return {
      ok: false,
      status: 502,
      error: 'We could not send your message. Please message us on WhatsApp instead.',
    };
  }
  return { ok: true, message: THANKS };
}
