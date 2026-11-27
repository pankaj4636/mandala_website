/** Offers and codes the artist manages (FR-AD-09, FR-OF-01..05, FR-OF-11). Pure: mirrors the offers table constraints. */
import { paiseToRupees, rupeesToPaise } from './admin-commissions';

export const OFFER_KINDS = ['percent', 'flat', 'free_shipping', 'buy_n'] as const;
export const OFFER_SCOPES = ['all', 'prints', 'originals', 'artworks', 'series', 'collection'] as const;

export interface OfferForm {
  name: string;
  code: string; // empty = automatic offer
  kind: string;
  value: string; // percent, or rupees for flat
  buyN: string;
  maxDiscount: string; // rupees
  minOrder: string; // rupees
  scope: string;
  scopeIds: string[];
  includeOriginals: boolean;
  firstOrderOnly: boolean;
  membersOnly: boolean;
  startsAt: string; // yyyy-mm-dd
  endsAt: string;
  maxUses: string;
  perCustomerLimit: string;
  showBadge: boolean;
  active: boolean;
}

export const EMPTY_OFFER: OfferForm = {
  name: '',
  code: '',
  kind: 'percent',
  value: '10',
  buyN: '',
  maxDiscount: '',
  minOrder: '',
  scope: 'prints',
  scopeIds: [],
  includeOriginals: false,
  firstOrderOnly: false,
  membersOnly: false,
  startsAt: '',
  endsAt: '',
  maxUses: '',
  perCustomerLimit: '',
  showBadge: true,
  active: true,
};

export type OfferPlan =
  | { ok: true; row: Record<string, string | number | boolean | string[] | null> }
  | { ok: false; errors: string[] };

const isDay = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s));
const posInt = (s: string): number | null | undefined => {
  const t = s.trim();
  if (t === '') return null;
  const n = Number(t);
  return Number.isInteger(n) && n > 0 ? n : undefined;
};

export function planOffer(f: OfferForm): OfferPlan {
  const errors: string[] = [];
  if (!f.name.trim()) errors.push('Give the offer a name.');
  const code = f.code.trim().toUpperCase();
  if (code && !/^[A-Z0-9][A-Z0-9-]{3,29}$/.test(code))
    errors.push('A code needs 4 to 30 letters, numbers or dashes.');
  if (!(OFFER_KINDS as readonly string[]).includes(f.kind)) errors.push('Choose what the offer gives.');

  let value = 0;
  let buyN: number | null = null;
  if (f.kind === 'percent' || f.kind === 'buy_n') {
    value = Number(f.value);
    if (!Number.isInteger(value) || value < 1 || value > 100)
      errors.push('The percentage must be a whole number from 1 to 100.');
  }
  if (f.kind === 'buy_n') {
    const n = Number(f.buyN);
    if (!Number.isInteger(n) || n < 2) errors.push('"Buy N" needs N of at least 2.');
    else buyN = n;
  }
  if (f.kind === 'flat') {
    const p = rupeesToPaise(f.value);
    if (!p) errors.push('Enter the flat discount in rupees.');
    else value = p;
  }
  const maxDiscount = rupeesToPaise(f.maxDiscount);
  if (maxDiscount === undefined) errors.push('Maximum discount must be rupees, or empty.');
  const minOrder = rupeesToPaise(f.minOrder);
  if (minOrder === undefined) errors.push('Minimum order must be rupees, or empty.');

  if (!(OFFER_SCOPES as readonly string[]).includes(f.scope))
    errors.push('Choose what the offer applies to.');
  if (!['all', 'prints', 'originals'].includes(f.scope) && f.scopeIds.length === 0)
    errors.push('Choose at least one artwork, series or collection.');
  if (f.scope === 'originals' && !f.includeOriginals)
    errors.push('An offer for originals must have "include originals" ticked.');

  for (const [label, v] of [
    ['start', f.startsAt],
    ['end', f.endsAt],
  ] as const)
    if (v && !isDay(v)) errors.push(`The ${label} date is not valid.`);
  if (f.startsAt && f.endsAt && f.endsAt < f.startsAt) errors.push('The offer must end after it starts.');
  const maxUses = posInt(f.maxUses);
  const perCustomer = posInt(f.perCustomerLimit);
  if (maxUses === undefined) errors.push('Total uses must be a whole number, or empty for unlimited.');
  if (perCustomer === undefined) errors.push('Uses per customer must be a whole number, or empty.');

  if (errors.length > 0) return { ok: false, errors };
  return {
    ok: true,
    row: {
      name: f.name.trim(),
      code: code || null,
      kind: f.kind,
      value,
      buy_n: buyN,
      max_discount_paise: maxDiscount ?? null,
      min_order_paise: minOrder ?? 0,
      scope: f.scope,
      scope_ids: ['all', 'prints', 'originals'].includes(f.scope) ? [] : f.scopeIds,
      include_originals: f.scope === 'originals' ? true : f.includeOriginals,
      first_order_only: f.firstOrderOnly,
      members_only: f.membersOnly,
      starts_at: f.startsAt ? `${f.startsAt}T00:00:00+05:30` : null,
      ends_at: f.endsAt ? `${f.endsAt}T23:59:59+05:30` : null,
      max_uses: maxUses ?? null,
      per_customer_limit: perCustomer ?? null,
      show_badge: code ? false : f.showBadge, // only automatic offers are shown on the storefront
      active: f.active,
    },
  };
}

/** Letters and digits without look-alikes (no 0/O, 1/I/L), so codes read out over WhatsApp are not mistyped. */
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

export function generateCodes(
  count: number,
  prefix: string,
  random: (n: number) => Uint8Array = (n) => crypto.getRandomValues(new Uint8Array(n)),
): string[] {
  const n = Math.min(Math.max(Math.floor(count), 1), 200);
  const p = prefix
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 12);
  const out = new Set<string>();
  while (out.size < n) {
    const bytes = random(8); // 8 characters from 31 symbols: not guessable (NFR-SC-13)
    const body = Array.from(bytes, (b) => ALPHABET[b % ALPHABET.length]).join('');
    out.add(p ? `${p}-${body}` : body);
  }
  return [...out];
}

export interface OfferRow {
  name: string;
  code: string | null;
  kind: string;
  value: number;
  buy_n: number | null;
  max_discount_paise: number | null;
  min_order_paise: number;
  scope: string;
  scope_ids: string[] | null;
  include_originals: boolean;
  first_order_only: boolean;
  members_only: boolean;
  starts_at: string | null;
  ends_at: string | null;
  max_uses: number | null;
  per_customer_limit: number | null;
  show_badge: boolean;
  active: boolean;
}

export function formFromOffer(o: OfferRow): OfferForm {
  const day = (v: string | null) =>
    v ? new Date(new Date(v).getTime() + 5.5 * 3600_000).toISOString().slice(0, 10) : '';
  return {
    name: o.name,
    code: o.code ?? '',
    kind: o.kind,
    value: o.kind === 'flat' ? paiseToRupees(o.value) : String(o.value),
    buyN: o.buy_n?.toString() ?? '',
    maxDiscount: paiseToRupees(o.max_discount_paise),
    minOrder: o.min_order_paise ? paiseToRupees(o.min_order_paise) : '',
    scope: o.scope,
    scopeIds: o.scope_ids ?? [],
    includeOriginals: o.include_originals,
    firstOrderOnly: o.first_order_only,
    membersOnly: o.members_only,
    startsAt: day(o.starts_at),
    endsAt: day(o.ends_at),
    maxUses: o.max_uses?.toString() ?? '',
    perCustomerLimit: o.per_customer_limit?.toString() ?? '',
    showBadge: o.show_badge,
    active: o.active,
  };
}
