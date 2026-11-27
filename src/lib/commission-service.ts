/**
 * Commission requests (FR-CM-03, FR-CM-04). The form is validated here on the server; reference images and the
 * sketch are already uploaded to our Cloudinary by the browser, so only their URLs arrive, and only URLs on our
 * own Cloudinary account are accepted. The artist is emailed everything, and the buyer gets a prefilled WhatsApp message.
 */
import { isEmail } from './account';
import { normalisePhone } from './checkout-form';
import { escapeHtml, type Email } from './order-emails';
import { waLink } from './whatsapp';

export const BUDGET_BANDS = [
  'Under ₹5,000',
  '₹5,000 to ₹10,000',
  '₹10,000 to ₹25,000',
  '₹25,000 to ₹50,000',
  'Above ₹50,000',
  'Not sure yet',
] as const;
export const SIZES = [
  'A4 (21 × 30 cm)',
  'A3 (30 × 42 cm)',
  'A2 (42 × 60 cm)',
  'Larger, I will describe it',
  'Not sure yet',
] as const;
export const OCCASIONS = [
  'Housewarming',
  'Wedding or anniversary',
  'Birth or baby',
  'Gift for someone',
  'Pooja room or meditation',
  'For myself',
  'Other',
] as const;

export interface CommissionInput {
  name?: unknown;
  phone?: unknown;
  email?: unknown;
  occasion?: unknown;
  size?: unknown;
  colours?: unknown;
  meaning?: unknown;
  budgetBand?: unknown;
  deadline?: unknown;
  referenceArtworkSlug?: unknown;
  referenceUrls?: unknown;
  sketchUrl?: unknown;
  website?: unknown;
  turnstileToken?: unknown;
}

export interface NewCommission {
  name: string;
  phone: string;
  email: string;
  occasion: string | null;
  size: string | null;
  colours: string | null;
  meaning: string | null;
  budgetBand: string | null;
  deadline: string | null;
  /** slug of the artwork the buyer wants "in my colours"; the repo turns it into an id */
  referenceArtworkSlug: string | null;
  referenceUrls: string[];
  sketchUrl: string | null;
}

export interface CommissionRepo {
  /** stores the request and returns its reference such as CM-0007 */
  create(c: NewCommission): Promise<string>;
}

export type CommissionResult =
  | { ok: true; ref: string; whatsappUrl: string }
  | { ok: false; status: 400 | 403 | 502; error: string; field?: string };

const str = (v: unknown, max: number): string => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const orNull = (s: string) => (s === '' ? null : s);
const oneOf = (v: string, list: readonly string[]) => (list.includes(v) ? v : '');

const isoDate = (s: string): boolean => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s));

/** only images on our own Cloudinary account, at most `max` of them */
export function cleanUrls(raw: unknown, prefix: string, max: number): string[] | null {
  if (raw === undefined || raw === null || raw === '') return [];
  if (!Array.isArray(raw) || raw.length > max) return null;
  const out: string[] = [];
  for (const u of raw) {
    if (typeof u !== 'string' || u.length > 500 || !u.startsWith(prefix)) return null;
    out.push(u);
  }
  return out;
}

export function commissionEmail(c: NewCommission, ref: string, to: string): Email & { replyTo: string } {
  const rows: [string, string | null][] = [
    ['Reference', ref],
    ['Name', c.name],
    ['Phone', c.phone],
    ['Email', c.email],
    ['Occasion', c.occasion],
    ['Size', c.size],
    ['Colours', c.colours],
    ['Meaning or names', c.meaning],
    ['Budget', c.budgetBand],
    ['Needed by', c.deadline],
  ];
  const links = [
    ...c.referenceUrls.map((u, i) => [`Reference image ${i + 1}`, u] as const),
    ...(c.sketchUrl ? [['Sketch', c.sketchUrl] as const] : []),
  ];
  return {
    to,
    replyTo: c.email,
    subject: `New commission request ${ref} from ${c.name}`,
    html: `<table cellpadding="6" style="font-family:Helvetica,Arial,sans-serif;font-size:15px">${rows
      .filter(([, v]) => v)
      .map(
        ([k, v]) =>
          `<tr><td><strong>${k}</strong></td><td style="white-space:pre-wrap">${escapeHtml(v ?? '')}</td></tr>`,
      )
      .join(
        '',
      )}${links.map(([k, u]) => `<tr><td><strong>${k}</strong></td><td><a href="${escapeHtml(u)}">${escapeHtml(u)}</a></td></tr>`).join('')}</table>`,
    text: [
      ...rows.filter(([, v]) => v).map(([k, v]) => `${k}: ${v}`),
      ...links.map(([k, u]) => `${k}: ${u}`),
    ].join('\n'),
  };
}

export function whatsappSummary(c: NewCommission, ref: string): string {
  const bits = [
    c.occasion && `for ${c.occasion.toLowerCase()}`,
    c.size && `size ${c.size}`,
    c.colours && `colours: ${c.colours}`,
  ].filter(Boolean);
  return `Hi, I just sent a commission request (${ref}).${bits.length ? ` ${bits.join(', ')}.` : ''} Could we talk about it?`;
}

export async function submitCommission(
  input: CommissionInput,
  deps: {
    repo: CommissionRepo;
    verifyHuman: (token: unknown) => Promise<boolean>;
    send: (e: Email & { replyTo: string }) => Promise<unknown>;
    artistEmail: string;
    whatsappNumber: string;
    /** e.g. https://res.cloudinary.com/<cloud>/ */
    uploadPrefix: string;
    today?: string;
  },
): Promise<CommissionResult> {
  if (str(input.website, 100))
    return {
      ok: true,
      ref: 'CM-0000',
      whatsappUrl: waLink(deps.whatsappNumber, 'Hi, I would like to commission a mandala.'),
    };
  const bad = (field: string, error: string): CommissionResult => ({ ok: false, status: 400, error, field });

  const name = str(input.name, 100);
  const email = str(input.email, 254).toLowerCase();
  const phone = normalisePhone(str(input.phone, 20));
  if (name.length < 2) return bad('name', 'Please enter your name.');
  if (!/^\+?[0-9]{10,15}$/.test(phone))
    return bad('phone', 'Enter a valid phone number so we can reach you on WhatsApp.');
  if (!isEmail(email)) return bad('email', 'Enter a valid email address.');

  const deadline = str(input.deadline, 10);
  const today = deps.today ?? new Date().toISOString().slice(0, 10);
  if (deadline && (!isoDate(deadline) || deadline < today))
    return bad('deadline', 'Choose a date that has not passed, or leave it empty.');
  const refUrls = cleanUrls(input.referenceUrls, deps.uploadPrefix, 3);
  if (refUrls === null) return bad('referenceUrls', 'You can add up to 3 reference images.');
  const sketch = cleanUrls(input.sketchUrl ? [input.sketchUrl] : [], deps.uploadPrefix, 1);
  if (sketch === null) return bad('sketchUrl', 'The sketch could not be attached.');
  const artworkSlug = str(input.referenceArtworkSlug, 100);

  const c: NewCommission = {
    name,
    phone,
    email,
    occasion: orNull(oneOf(str(input.occasion, 60), OCCASIONS)),
    size: orNull(oneOf(str(input.size, 60), SIZES)),
    colours: orNull(str(input.colours, 200)),
    meaning: orNull(str(input.meaning, 1500)),
    budgetBand: orNull(oneOf(str(input.budgetBand, 60), BUDGET_BANDS)),
    deadline: orNull(deadline),
    referenceArtworkSlug: /^[a-z0-9]+(-[a-z0-9]+)*$/.test(artworkSlug) ? artworkSlug : null,
    referenceUrls: refUrls,
    sketchUrl: sketch[0] ?? null,
  };

  if (!(await deps.verifyHuman(input.turnstileToken)))
    return { ok: false, status: 403, error: 'We could not confirm you are human. Please try again.' };
  let ref: string;
  try {
    ref = await deps.repo.create(c);
  } catch {
    return {
      ok: false,
      status: 502,
      error: 'We could not save your request. Please message us on WhatsApp instead.',
    };
  }
  // the request is saved; a failed notification must not make the buyer think it was lost
  try {
    await deps.send(commissionEmail(c, ref, deps.artistEmail));
  } catch {
    console.error('commission email failed', ref);
  }
  return { ok: true, ref, whatsappUrl: waLink(deps.whatsappNumber, whatsappSummary(c, ref)) };
}
