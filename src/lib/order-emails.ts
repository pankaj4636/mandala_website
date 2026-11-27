/**
 * Transactional order emails (FR-OR-01, FR-OR-02). Pure builders returning subject, HTML and plain
 * text; every dynamic value is HTML-escaped. Plain, table-free markup keeps it readable everywhere.
 */
import { formatINR } from './money';
import type { OrderView } from './order-view';

export interface Email {
  to: string;
  subject: string;
  html: string;
  text: string;
  /** extra headers, e.g. List-Unsubscribe on marketing mail */
  headers?: Record<string, string>;
}

export const escapeHtml = (s: string): string =>
  s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

interface Ctx {
  siteName: string;
  siteUrl: string;
  artistEmail: string;
  dispatchDays: number;
}

const shell = (siteName: string, body: string) =>
  `<div style="font-family:Georgia,serif;max-width:560px;margin:0 auto;padding:24px;color:#2b2622;background:#faf7f2"><h1 style="font-size:22px;margin:0 0 16px">${escapeHtml(siteName)}</h1>${body}</div>`;

const itemLines = (o: OrderView) =>
  o.items.map((i) => `${i.title}${i.qty > 1 ? ` × ${i.qty}` : ''} — ${formatINR(i.pricePaise * i.qty)}`);

/** Link a guest can use to see their order without an account (FR-OR-04). */
export const orderLink = (siteUrl: string, o: OrderView, token: string): string =>
  `${siteUrl.replace(/\/+$/, '')}/order/${o.id}?t=${encodeURIComponent(token)}`;

export function customerReceipt(o: OrderView, token: string, c: Ctx): Email {
  const link = orderLink(c.siteUrl, o, token);
  const lines = itemLines(o);
  const totals = [
    `Subtotal: ${formatINR(o.subtotalPaise)}`,
    ...(o.discountPaise > 0 ? [`Discount: −${formatINR(o.discountPaise)}`] : []),
    `Shipping: ${o.shippingPaise === 0 ? 'Free' : formatINR(o.shippingPaise)}`,
    `Total paid: ${formatINR(o.totalPaise)}`,
  ];
  const certs = o.items.filter((i) => i.coaSerial).map((i) => `Certificate ${i.coaSerial} for ${i.title}`);
  const intro = `Thank you, ${o.buyerName}. Your order ${o.number} is confirmed. We will dispatch it within ${c.dispatchDays} days and email you the tracking details.`;
  const text = [
    intro,
    '',
    ...lines,
    '',
    ...totals,
    ...(certs.length ? ['', ...certs] : []),
    '',
    `View your order: ${link}`,
    '',
    `Questions? Reply to this email.`,
  ].join('\n');
  const html = shell(
    c.siteName,
    `<p>${escapeHtml(intro)}</p><ul style="padding-left:18px">${lines.map((l) => `<li>${escapeHtml(l)}</li>`).join('')}</ul><p>${totals.map(escapeHtml).join('<br>')}</p>${certs.map((x) => `<p style="font-size:14px">${escapeHtml(x)}</p>`).join('')}<p><a href="${escapeHtml(link)}" style="color:#8a6a2a">View your order</a></p><p style="font-size:13px;color:#6b625a">Questions? Just reply to this email.</p>`,
  );
  return { to: o.email, subject: `Order ${o.number} confirmed`, html, text };
}

export function artistNewOrder(o: OrderView, c: Ctx): Email {
  const lines = itemLines(o);
  const text = [
    `New paid order ${o.number} from ${o.buyerName} (${o.email}).`,
    '',
    ...lines,
    '',
    `Total: ${formatINR(o.totalPaise)}`,
    `Pack and ship within ${c.dispatchDays} days.`,
  ].join('\n');
  const html = shell(c.siteName, `<p>${text.split('\n').map(escapeHtml).join('<br>')}</p>`);
  return { to: c.artistEmail, subject: `New order ${o.number}: ${formatINR(o.totalPaise)}`, html, text };
}

export function shippedNotice(o: OrderView, token: string, c: Ctx): Email {
  const link = orderLink(c.siteUrl, o, token);
  const track = o.trackingNo
    ? `Courier: ${o.courier ?? 'n/a'}, tracking number ${o.trackingNo}.`
    : 'Tracking details will follow shortly.';
  const text = `Good news, ${o.buyerName}: order ${o.number} is on its way. ${track}\n\nView your order: ${link}`;
  const html = shell(
    c.siteName,
    `<p>${escapeHtml(text.split('\n\n')[0] ?? '')}</p><p><a href="${escapeHtml(link)}" style="color:#8a6a2a">View your order</a></p>`,
  );
  return { to: o.email, subject: `Order ${o.number} has shipped`, html, text };
}
