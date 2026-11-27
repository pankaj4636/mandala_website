/**
 * WhatsApp click-to-chat links (FR-CT-01, FR-CL-10, FR-CM-04). No API in v1.0, just
 * https://wa.me/<number>?text=<message>, with text that knows which page the buyer is on.
 */

/** Digits only, with country code: "+91 98765 43210" → "919876543210". */
export function normaliseWhatsAppNumber(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  const withCountry = digits.length === 10 ? `91${digits}` : digits;
  if (!/^[1-9]\d{9,14}$/.test(withCountry)) {
    throw new Error(`Invalid WhatsApp number: ${raw}`);
  }
  return withCountry;
}

export function waLink(number: string, text?: string): string {
  const base = `https://wa.me/${normaliseWhatsAppNumber(number)}`;
  return text ? `${base}?text=${encodeURIComponent(text)}` : base;
}

export type WaContext =
  | { page: 'artwork'; title: string; slug: string; url: string; variantLabel?: string }
  | { page: 'commission'; ref?: string; summary?: string }
  | {
      page: 'commission-request';
      ref: string;
      name: string;
      occasion?: string;
      size?: string;
      deadline?: string;
    }
  | { page: 'order'; number: string }
  | { page: 'see-it-live'; title: string; url: string }
  | { page: 'general'; path?: string };

/** Page-aware prefilled message (FR-CT-01). */
export function waMessage(ctx: WaContext): string {
  switch (ctx.page) {
    case 'artwork':
      return [
        `Hi! I'm interested in "${ctx.title}"${ctx.variantLabel ? ` (${ctx.variantLabel})` : ''}.`,
        `Ref: ${ctx.slug}`,
        ctx.url,
      ].join('\n');
    case 'see-it-live':
      return `Hi! Could I see "${ctx.title}" on a quick video call before buying?\n${ctx.url}`;
    case 'commission':
      return ctx.ref
        ? `Hi! Following up on my commission request ${ctx.ref}.${ctx.summary ? `\n${ctx.summary}` : ''}`
        : "Hi! I'd love a custom mandala. Can we talk about a commission?";
    case 'commission-request':
      return [
        `Hi! I just sent commission request ${ctx.ref}.`,
        `Name: ${ctx.name}`,
        ctx.occasion ? `Occasion: ${ctx.occasion}` : null,
        ctx.size ? `Size: ${ctx.size}` : null,
        ctx.deadline ? `Needed by: ${ctx.deadline}` : null,
      ]
        .filter(Boolean)
        .join('\n');
    case 'order':
      return `Hi! I have a question about my order ${ctx.number}.`;
    case 'general':
      return ctx.path && ctx.path !== '/'
        ? `Hi! I was looking at your website (${ctx.path}) and have a question.`
        : 'Hi! I found your mandala art and have a question.';
  }
}
