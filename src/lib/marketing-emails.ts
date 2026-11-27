/**
 * Marketing emails (FR-EM-03, FR-EM-07, FR-EM-14). Table layout with inline styles for Gmail, Outlook and
 * Apple Mail; every dynamic value is escaped; one-click unsubscribe headers and a footer on every send.
 */
import { escapeHtml, type Email } from './order-emails';
import { formatINR } from './money';
import { signToken } from './signed-token';

export interface EmailArtwork {
  id: string;
  slug: string;
  title: string;
  imageUrl: string | null;
  imageAlt: string;
  size: string | null;
  medium: string | null;
  /** plain text, already stripped of HTML */
  storyExcerpt: string;
  /** price of the original, or null if prints only */
  originalPricePaise: number | null;
  printFromPaise: number | null;
}

export interface MarketingCtx {
  siteName: string;
  siteUrl: string;
  whatsapp: string;
  /** postal contact required in the footer (FR-EM-07) */
  postalAddress: string;
  tokenSecret: string;
  campaignId: string;
}

export interface Recipient {
  subscriberId: string;
  email: string;
}

const base = (u: string) => u.replace(/\/+$/, '');

export function utm(url: string, campaignId: string, content: string): string {
  const u = new URL(url);
  u.searchParams.set('utm_source', 'email');
  u.searchParams.set('utm_medium', 'campaign');
  u.searchParams.set('utm_campaign', campaignId);
  u.searchParams.set('utm_content', content);
  return u.toString();
}

/** Signed one-click links, valid for a year, usable without logging in (NFR-PR-06). */
export async function unsubscribeLinks(ctx: MarketingCtx, subscriberId: string, now = Date.now()) {
  const exp = Math.floor(now / 1000) + 365 * 24 * 3600;
  const [u, p] = await Promise.all([
    signToken({ sub: subscriberId, purpose: 'unsubscribe', exp }, ctx.tokenSecret),
    signToken({ sub: subscriberId, purpose: 'preferences', exp }, ctx.tokenSecret),
  ]);
  return {
    unsubscribe: `${base(ctx.siteUrl)}/unsubscribe?t=${encodeURIComponent(u)}`,
    preferences: `${base(ctx.siteUrl)}/preferences?t=${encodeURIComponent(p)}`,
  };
}

const priceLine = (a: EmailArtwork): string =>
  a.originalPricePaise !== null
    ? `Original, one of one · ${formatINR(a.originalPricePaise)}`
    : a.printFromPaise !== null
      ? `Prints from ${formatINR(a.printFromPaise)}`
      : '';

function artworkBlock(a: EmailArtwork, ctx: MarketingCtx): string {
  const href = utm(`${base(ctx.siteUrl)}/collection/${a.slug}`, ctx.campaignId, a.slug);
  const meta = [a.size, a.medium].filter(Boolean).join(' · ');
  return `<tr><td style="padding:0 0 28px">
${a.imageUrl ? `<a href="${escapeHtml(href)}"><img src="${escapeHtml(a.imageUrl)}" alt="${escapeHtml(a.imageAlt)}" width="552" style="display:block;width:100%;max-width:552px;height:auto;border:0"></a>` : ''}
<h2 style="font-family:Georgia,'Times New Roman',serif;font-size:24px;font-weight:normal;margin:16px 0 4px;color:#2b2622">${escapeHtml(a.title)}</h2>
${meta ? `<p style="margin:0 0 8px;font-size:14px;color:#6b625a">${escapeHtml(meta)}</p>` : ''}
${a.storyExcerpt ? `<p style="margin:0 0 8px;font-size:16px;line-height:1.5;color:#2b2622">${escapeHtml(a.storyExcerpt)}</p>` : ''}
<p style="margin:0 0 16px;font-size:16px;color:#2b2622">${escapeHtml(priceLine(a))}</p>
<a href="${escapeHtml(href)}" style="display:inline-block;background:#8a6a2a;color:#faf7f2;text-decoration:none;padding:12px 22px;border-radius:999px;font-size:15px">View the artwork</a>
</td></tr>`;
}

export function newArtworkSubject(artworks: readonly EmailArtwork[]): string {
  if (artworks.length === 1) return `New mandala: ${artworks[0]?.title ?? ''}`;
  return `${artworks.length} new mandalas`;
}

/** One email per recipient; the same builder serves a single artwork or a combined window (FR-EM-05). */
export async function newArtworkEmail(
  artworks: readonly EmailArtwork[],
  r: Recipient,
  ctx: MarketingCtx,
): Promise<Email> {
  const links = await unsubscribeLinks(ctx, r.subscriberId);
  const subject = newArtworkSubject(artworks);
  const wa = `https://wa.me/${ctx.whatsapp.replace(/\D/g, '')}?text=${encodeURIComponent(`Hi, I saw ${artworks.length === 1 ? artworks[0]?.title : 'the new mandalas'} and would like to know more.`)}`;
  const heading =
    artworks.length === 1 ? 'A new mandala is ready' : `${artworks.length} new mandalas are ready`;
  const html = `<!doctype html><html lang="en"><body style="margin:0;background:#faf7f2">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#faf7f2"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="width:100%;max-width:600px;font-family:Helvetica,Arial,sans-serif;color:#2b2622">
<tr><td style="padding:0 24px 8px"><p style="font-family:Georgia,'Times New Roman',serif;font-size:20px;color:#8a6a2a;margin:0">${escapeHtml(ctx.siteName)}</p>
<h1 style="font-family:Georgia,'Times New Roman',serif;font-size:30px;font-weight:normal;margin:12px 0 24px">${escapeHtml(heading)}</h1></td></tr>
<tr><td style="padding:0 24px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0">${artworks.map((a) => artworkBlock(a, ctx)).join('')}</table></td></tr>
<tr><td style="padding:0 24px 24px"><a href="${escapeHtml(wa)}" style="color:#8a6a2a;font-size:15px">Questions? Message us on WhatsApp</a></td></tr>
<tr><td style="padding:16px 24px;border-top:1px solid #e6dfd3;font-size:12px;line-height:1.6;color:#6b625a">
You are receiving this because you asked to hear about new artworks.<br>
<a href="${escapeHtml(links.preferences)}" style="color:#6b625a">Email preferences</a> · <a href="${escapeHtml(links.unsubscribe)}" style="color:#6b625a">Unsubscribe</a><br>
${escapeHtml(ctx.siteName)} · ${escapeHtml(ctx.postalAddress)}</td></tr>
</table></td></tr></table></body></html>`;
  const text = [
    heading,
    '',
    ...artworks
      .flatMap((a) => [
        a.title,
        [a.size, a.medium].filter(Boolean).join(' · '),
        a.storyExcerpt,
        priceLine(a),
        utm(`${base(ctx.siteUrl)}/collection/${a.slug}`, ctx.campaignId, a.slug),
        '',
      ])
      .filter((x, i, arr) => !(x === '' && arr[i - 1] === '')),
    `WhatsApp: ${wa}`,
    '',
    `Email preferences: ${links.preferences}`,
    `Unsubscribe: ${links.unsubscribe}`,
    `${ctx.siteName} · ${ctx.postalAddress}`,
  ].join('\n');
  return {
    to: r.email,
    subject,
    html,
    text,
    headers: {
      'List-Unsubscribe': `<${links.unsubscribe}>`,
      'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
    },
  };
}

/** FR-EM-14: Gmail clips messages over about 102 KB, so stay safely under 100 KB. */
export const MAX_EMAIL_BYTES = 100 * 1024;
export const emailBytes = (e: Email): number => new TextEncoder().encode(e.html).length;

export interface WelcomeInfo {
  code: string;
  percent: number;
  /** ISO date the code stops working */
  endsAt: string;
}

/** Welcome email with the artist's story and the single-use code (FR-EM-11, FR-OF-10). */
export async function welcomeEmail(
  w: WelcomeInfo,
  r: Recipient,
  ctx: MarketingCtx & { artistStory: string },
): Promise<Email> {
  const links = await unsubscribeLinks(ctx, r.subscriberId);
  const until = new Date(w.endsAt).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'Asia/Kolkata',
  });
  const shop = utm(`${base(ctx.siteUrl)}/collection`, ctx.campaignId, 'welcome');
  const lead = `Thank you for joining. Here is ${w.percent}% off your first print order, valid until ${until}.`;
  const html = `<!doctype html><html lang="en"><body style="margin:0;background:#faf7f2">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#faf7f2"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="width:100%;max-width:600px;font-family:Helvetica,Arial,sans-serif;color:#2b2622">
<tr><td style="padding:0 24px"><p style="font-family:Georgia,'Times New Roman',serif;font-size:20px;color:#8a6a2a;margin:0">${escapeHtml(ctx.siteName)}</p>
<h1 style="font-family:Georgia,'Times New Roman',serif;font-size:30px;font-weight:normal;margin:12px 0 16px">Welcome</h1>
<p style="font-size:16px;line-height:1.6;margin:0 0 20px">${escapeHtml(lead)}</p>
<p style="margin:0 0 20px;padding:16px;border:1px dashed #8a6a2a;text-align:center;font-size:22px;letter-spacing:2px;font-family:Georgia,serif">${escapeHtml(w.code)}</p>
<p style="font-size:14px;color:#6b625a;margin:0 0 24px">One use only, on prints. Enter it at checkout.</p>
<p style="font-size:16px;line-height:1.7;margin:0 0 24px">${escapeHtml(ctx.artistStory)}</p>
<p style="margin:0 0 28px"><a href="${escapeHtml(shop)}" style="background:#2b2622;color:#faf7f2;padding:12px 24px;text-decoration:none;display:inline-block">Browse the collection</a></p></td></tr>
<tr><td style="padding:16px 24px;border-top:1px solid #e6dfd3;font-size:12px;line-height:1.6;color:#6b625a">
You are receiving this because you signed up on our website.<br>
<a href="${escapeHtml(links.preferences)}" style="color:#6b625a">Email preferences</a> · <a href="${escapeHtml(links.unsubscribe)}" style="color:#6b625a">Unsubscribe</a><br>
${escapeHtml(ctx.siteName)} · ${escapeHtml(ctx.postalAddress)}</td></tr>
</table></td></tr></table></body></html>`;
  const text = [
    'Welcome',
    '',
    lead,
    `Your code: ${w.code} (one use only, on prints)`,
    '',
    ctx.artistStory,
    '',
    `Browse the collection: ${shop}`,
    '',
    `Email preferences: ${links.preferences}`,
    `Unsubscribe: ${links.unsubscribe}`,
    `${ctx.siteName} · ${ctx.postalAddress}`,
  ].join('\n');
  return {
    to: r.email,
    subject: `Welcome to ${ctx.siteName}: ${w.percent}% off your first print`,
    html,
    text,
    headers: {
      'List-Unsubscribe': `<${links.unsubscribe}>`,
      'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
    },
  };
}

/** One-time reply to a "Notify me" request (FR-EM-13). Sent because the person asked, so no list headers. */
export function stockAlertEmail(
  kind: 'back_in_stock' | 'similar',
  a: EmailArtwork,
  to: string,
  variantLabel: string | null,
  ctx: Omit<MarketingCtx, 'tokenSecret'>,
): Email {
  const heading =
    kind === 'back_in_stock'
      ? `${a.title}${variantLabel ? ` (${variantLabel})` : ''} is back in stock`
      : `A new piece you might love: ${a.title}`;
  const intro =
    kind === 'back_in_stock'
      ? 'You asked us to let you know. Prints can sell out again, so do not wait too long.'
      : 'You asked to hear about similar pieces. This one is from the same series.';
  const href = utm(`${base(ctx.siteUrl)}/collection/${a.slug}`, ctx.campaignId, a.slug);
  const html = `<!doctype html><html lang="en"><body style="margin:0;background:#faf7f2">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#faf7f2"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="width:100%;max-width:600px;font-family:Helvetica,Arial,sans-serif;color:#2b2622">
<tr><td style="padding:0 24px 8px"><p style="font-family:Georgia,'Times New Roman',serif;font-size:20px;color:#8a6a2a;margin:0">${escapeHtml(ctx.siteName)}</p>
<h1 style="font-family:Georgia,'Times New Roman',serif;font-size:28px;font-weight:normal;margin:12px 0 12px">${escapeHtml(heading)}</h1>
<p style="font-size:16px;line-height:1.6;margin:0 0 20px">${escapeHtml(intro)}</p></td></tr>
<tr><td style="padding:0 24px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0">${artworkBlock(a, ctx as MarketingCtx)}</table></td></tr>
<tr><td style="padding:16px 24px;border-top:1px solid #e6dfd3;font-size:12px;line-height:1.6;color:#6b625a">
You asked us to email you about this piece. This is a one-time message and we will not add you to any list.<br>
${escapeHtml(ctx.siteName)} · ${escapeHtml(ctx.postalAddress)}</td></tr>
</table></td></tr></table></body></html>`;
  const text = [
    heading,
    '',
    intro,
    '',
    a.title,
    priceLine(a),
    href,
    '',
    'You asked us to email you about this piece. This is a one-time message.',
    `${ctx.siteName} · ${ctx.postalAddress}`,
  ].join('\n');
  return { to, subject: heading, html, text };
}

export interface OfferInfo {
  name: string;
  /** null for an automatic offer: the email says it applies at checkout */
  code: string | null;
  kind: 'percent' | 'flat' | 'free_shipping' | 'buy_n';
  value: number;
  buyN: number | null;
  minOrderPaise: number;
  endsAt: Date | null;
}

export function offerHeadline(o: OfferInfo): string {
  switch (o.kind) {
    case 'percent':
      return `${o.value}% off`;
    case 'flat':
      return `${formatINR(o.value)} off`;
    case 'free_shipping':
      return 'Free shipping';
    case 'buy_n':
      return `Buy ${o.buyN ?? 2}, get ${o.value}% off`;
  }
}

const IST_DATE = new Intl.DateTimeFormat('en-IN', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  timeZone: 'Asia/Kolkata',
});

/** An offer announcement, optionally with pieces to look at. Works for any segment (FR-EM-10). */
export async function offerEmail(
  offer: OfferInfo,
  artworks: readonly EmailArtwork[],
  r: Recipient,
  ctx: MarketingCtx,
  subjectOverride?: string,
): Promise<Email> {
  const links = await unsubscribeLinks(ctx, r.subscriberId);
  const headline = offerHeadline(offer);
  const subject = subjectOverride || `${headline}: ${offer.name}`;
  const how = offer.code ? `Use code ${offer.code} at checkout.` : 'Applied automatically at checkout.';
  const fine = [
    offer.minOrderPaise > 0 ? `On orders above ${formatINR(offer.minOrderPaise)}.` : '',
    offer.endsAt ? `Valid until ${IST_DATE.format(offer.endsAt)}.` : '',
  ]
    .filter(Boolean)
    .join(' ');
  const shop = utm(`${base(ctx.siteUrl)}/collection`, ctx.campaignId, 'shop');
  const html = `<!doctype html><html lang="en"><body style="margin:0;background:#faf7f2">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#faf7f2"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="width:100%;max-width:600px;font-family:Helvetica,Arial,sans-serif;color:#2b2622">
<tr><td style="padding:0 24px 8px"><p style="font-family:Georgia,'Times New Roman',serif;font-size:20px;color:#8a6a2a;margin:0">${escapeHtml(ctx.siteName)}</p>
<h1 style="font-family:Georgia,'Times New Roman',serif;font-size:34px;font-weight:normal;margin:12px 0 8px">${escapeHtml(headline)}</h1>
<p style="font-size:18px;margin:0 0 12px">${escapeHtml(offer.name)}</p>
<p style="font-size:16px;margin:0 0 4px"><strong>${escapeHtml(how)}</strong></p>
${fine ? `<p style="font-size:14px;color:#6b625a;margin:0 0 20px">${escapeHtml(fine)}</p>` : ''}
<a href="${escapeHtml(shop)}" style="display:inline-block;background:#8a6a2a;color:#faf7f2;text-decoration:none;padding:12px 22px;border-radius:999px;font-size:15px;margin:0 0 24px">Browse the collection</a></td></tr>
${artworks.length ? `<tr><td style="padding:0 24px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0">${artworks.map((a) => artworkBlock(a, ctx)).join('')}</table></td></tr>` : ''}
<tr><td style="padding:16px 24px;border-top:1px solid #e6dfd3;font-size:12px;line-height:1.6;color:#6b625a">
You are receiving this because you asked to hear about offers.<br>
<a href="${escapeHtml(links.preferences)}" style="color:#6b625a">Email preferences</a> · <a href="${escapeHtml(links.unsubscribe)}" style="color:#6b625a">Unsubscribe</a><br>
${escapeHtml(ctx.siteName)} · ${escapeHtml(ctx.postalAddress)}</td></tr>
</table></td></tr></table></body></html>`;
  const text = [
    headline,
    offer.name,
    how,
    fine,
    '',
    `Browse: ${shop}`,
    ...artworks.flatMap((a) => [
      '',
      a.title,
      priceLine(a),
      utm(`${base(ctx.siteUrl)}/collection/${a.slug}`, ctx.campaignId, a.slug),
    ]),
    '',
    `Email preferences: ${links.preferences}`,
    `Unsubscribe: ${links.unsubscribe}`,
    `${ctx.siteName} · ${ctx.postalAddress}`,
  ]
    .filter((x, i, arr) => !(x === '' && (arr[i - 1] === '' || i === 0)))
    .join('\n');
  return {
    to: r.email,
    subject,
    html,
    text,
    headers: {
      'List-Unsubscribe': `<${links.unsubscribe}>`,
      'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
    },
  };
}

/** One gentle reminder about a checkout that was not finished (FR-EM-12). Only pieces still on sale are shown. */
export async function abandonedCartEmail(
  artworks: readonly EmailArtwork[],
  r: Recipient,
  ctx: MarketingCtx,
): Promise<Email> {
  const links = await unsubscribeLinks(ctx, r.subscriberId);
  const heading =
    artworks.length === 1
      ? `${artworks[0]?.title ?? 'Your mandala'} is still available`
      : 'Your mandalas are still available';
  const intro = artworks.some((a) => a.originalPricePaise !== null)
    ? 'You started a checkout and did not finish. Originals are one of one, so we can only hold them while you pay.'
    : 'You started a checkout and did not finish. Your pieces are still available.';
  const html = `<!doctype html><html lang="en"><body style="margin:0;background:#faf7f2">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#faf7f2"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="width:100%;max-width:600px;font-family:Helvetica,Arial,sans-serif;color:#2b2622">
<tr><td style="padding:0 24px 8px"><p style="font-family:Georgia,'Times New Roman',serif;font-size:20px;color:#8a6a2a;margin:0">${escapeHtml(ctx.siteName)}</p>
<h1 style="font-family:Georgia,'Times New Roman',serif;font-size:28px;font-weight:normal;margin:12px 0 12px">${escapeHtml(heading)}</h1>
<p style="font-size:16px;line-height:1.6;margin:0 0 20px">${escapeHtml(intro)}</p></td></tr>
<tr><td style="padding:0 24px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0">${artworks.map((a) => artworkBlock(a, ctx)).join('')}</table></td></tr>
<tr><td style="padding:16px 24px;border-top:1px solid #e6dfd3;font-size:12px;line-height:1.6;color:#6b625a">
This is a one-time reminder about a checkout you started.<br>
<a href="${escapeHtml(links.preferences)}" style="color:#6b625a">Email preferences</a> · <a href="${escapeHtml(links.unsubscribe)}" style="color:#6b625a">Unsubscribe</a><br>
${escapeHtml(ctx.siteName)} · ${escapeHtml(ctx.postalAddress)}</td></tr>
</table></td></tr></table></body></html>`;
  const text = [
    heading,
    '',
    intro,
    '',
    ...artworks.flatMap((a) => [
      a.title,
      priceLine(a),
      utm(`${base(ctx.siteUrl)}/collection/${a.slug}`, ctx.campaignId, a.slug),
      '',
    ]),
    `Email preferences: ${links.preferences}`,
    `Unsubscribe: ${links.unsubscribe}`,
    `${ctx.siteName} · ${ctx.postalAddress}`,
  ].join('\n');
  return {
    to: r.email,
    subject: heading,
    html,
    text,
    headers: {
      'List-Unsubscribe': `<${links.unsubscribe}>`,
      'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
    },
  };
}
