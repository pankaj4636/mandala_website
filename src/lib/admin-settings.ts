/** Site settings the artist edits (FR-AD-07). Pure form-to-JSON rules; the tab upserts each key into `settings`. */
import { isEmail } from './account';
import { paiseToRupees, rupeesToPaise } from './admin-commissions';
import type { SiteSettings } from './types';
import { normaliseWhatsAppNumber } from './whatsapp';

export interface SettingsForm {
  whatsapp: string;
  email: string;
  replyHours: string;
  rateS: string;
  rateM: string;
  rateL: string;
  freeThreshold: string;
  dispatchDays: string;
  captions: string;
  featuredSlugs: string;
  annEnabled: boolean;
  annText: string;
  annLink: string;
  annStarts: string;
  annEnds: string;
}

export function formFromSettings(s: SiteSettings): SettingsForm {
  return {
    whatsapp: s.contact.whatsapp,
    email: s.contact.email,
    replyHours: String(s.contact.reply_hours),
    rateS: paiseToRupees(s.shipping.rates_paise.S),
    rateM: paiseToRupees(s.shipping.rates_paise.M),
    rateL: paiseToRupees(s.shipping.rates_paise.L),
    freeThreshold: paiseToRupees(s.shipping.free_threshold_paise),
    dispatchDays: String(s.shipping.dispatch_days),
    captions: s.loader.captions.join('\n'),
    featuredSlugs: s.homepage.featured_slugs.join('\n'),
    annEnabled: s.announcement.enabled,
    annText: s.announcement.text,
    annLink: s.announcement.link ?? '',
    annStarts: s.announcement.starts_at?.slice(0, 10) ?? '',
    annEnds: s.announcement.ends_at?.slice(0, 10) ?? '',
  };
}

export type SettingsPlan =
  | { ok: true; values: Record<'contact' | 'shipping' | 'loader' | 'homepage' | 'announcement', unknown> }
  | { ok: false; errors: string[] };

const lines = (s: string) =>
  s
    .split(/[\n,]/)
    .map((x) => x.trim())
    .filter(Boolean);
const isDay = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s));

export function planSettings(f: SettingsForm): SettingsPlan {
  const errors: string[] = [];
  let whatsapp = '';
  try {
    whatsapp = normaliseWhatsAppNumber(f.whatsapp);
  } catch {
    errors.push('Enter a valid WhatsApp number with country code, for example 91 98765 43210.');
  }
  if (!isEmail(f.email)) errors.push('Enter a valid business email.');
  const hours = Number(f.replyHours);
  if (!Number.isInteger(hours) || hours < 1 || hours > 168) errors.push('Reply time must be 1 to 168 hours.');

  const rate = (label: string, v: string) => {
    const p = rupeesToPaise(v);
    if (!p) errors.push(`Enter the ${label} shipping rate in rupees.`);
    return p ?? 0;
  };
  const rates = { S: rate('small', f.rateS), M: rate('medium', f.rateM), L: rate('large', f.rateL) };
  const threshold = rupeesToPaise(f.freeThreshold);
  if (threshold === undefined) errors.push('Free-shipping amount must be rupees, or empty for none.');
  const dispatch = Number(f.dispatchDays);
  if (!Number.isInteger(dispatch) || dispatch < 1 || dispatch > 30)
    errors.push('Dispatch time must be 1 to 30 days.');

  const captions = lines(f.captions.replace(/,/g, ' ')).map((c) => c.slice(0, 80));
  if (captions.length === 0 || captions.length > 12)
    errors.push('Add 1 to 12 loader captions, one per line.');
  const slugs = lines(f.featuredSlugs);
  if (slugs.some((s) => !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(s)))
    errors.push('Featured items must be artwork web addresses, one per line.');

  if (f.annEnabled && !f.annText.trim())
    errors.push('Write the announcement text, or switch the announcement off.');
  if (f.annLink && !/^(\/|https:\/\/)/.test(f.annLink))
    errors.push('The announcement link must start with / or https://.');
  for (const [label, v] of [
    ['start', f.annStarts],
    ['end', f.annEnds],
  ] as const)
    if (v && !isDay(v)) errors.push(`The announcement ${label} date is not valid.`);
  if (f.annStarts && f.annEnds && f.annEnds < f.annStarts)
    errors.push('The announcement must end after it starts.');

  if (errors.length > 0) return { ok: false, errors };
  return {
    ok: true,
    values: {
      contact: { whatsapp, email: f.email.trim(), reply_hours: hours },
      shipping: { rates_paise: rates, free_threshold_paise: threshold ?? null, dispatch_days: dispatch },
      loader: { captions },
      homepage: { featured_slugs: slugs },
      announcement: {
        enabled: f.annEnabled,
        text: f.annText.trim(),
        link: f.annLink.trim() || null,
        starts_at: f.annStarts ? `${f.annStarts}T00:00:00+05:30` : null,
        ends_at: f.annEnds ? `${f.annEnds}T23:59:59+05:30` : null,
      },
    },
  };
}
