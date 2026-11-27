/** Customer list for the admin (FR-AD-06): who has bought, how much, and whether we may email them. Pure helpers. */
export interface CustomerRow {
  id: string;
  email: string;
  name: string | null;
  phone: string | null;
  created_at: string;
  deleted_at: string | null;
}
export interface OrderLite {
  email: string;
  status: string;
  total_paise: number;
  paid_at: string | null;
}
export interface SubscriberLite {
  email: string;
  verified_at: string | null;
  unsubscribed_at: string | null;
  suppressed_reason: string | null;
}

export interface CustomerSummary {
  id: string;
  email: string;
  name: string;
  phone: string | null;
  orders: number;
  spentPaise: number;
  lastOrderAt: string | null;
  emailStatus: 'subscribed' | 'unsubscribed' | 'bounced' | 'not_subscribed';
  joinedAt: string;
}

const COUNTED = new Set(['paid', 'packed', 'shipped', 'delivered']);

export function summarizeCustomers(
  customers: readonly CustomerRow[],
  orders: readonly OrderLite[],
  subs: readonly SubscriberLite[],
): CustomerSummary[] {
  const byEmail = new Map<string, { n: number; spent: number; last: string | null }>();
  for (const o of orders) {
    if (!COUNTED.has(o.status)) continue;
    const k = o.email.toLowerCase();
    const cur = byEmail.get(k) ?? { n: 0, spent: 0, last: null };
    cur.n += 1;
    cur.spent += o.total_paise;
    if (o.paid_at && (!cur.last || o.paid_at > cur.last)) cur.last = o.paid_at;
    byEmail.set(k, cur);
  }
  const subBy = new Map(subs.map((s) => [s.email.toLowerCase(), s]));
  return customers
    .filter((c) => !c.deleted_at) // a requested deletion is hidden at once (FR-AC-09)
    .map((c) => {
      const k = c.email.toLowerCase();
      const o = byEmail.get(k);
      const s = subBy.get(k);
      const emailStatus: CustomerSummary['emailStatus'] = !s
        ? 'not_subscribed'
        : s.suppressed_reason
          ? 'bounced'
          : s.unsubscribed_at
            ? 'unsubscribed'
            : s.verified_at
              ? 'subscribed'
              : 'not_subscribed';
      return {
        id: c.id,
        email: c.email,
        name: c.name ?? '',
        phone: c.phone,
        orders: o?.n ?? 0,
        spentPaise: o?.spent ?? 0,
        lastOrderAt: o?.last ?? null,
        emailStatus,
        joinedAt: c.created_at,
      };
    })
    .sort((a, b) => b.spentPaise - a.spentPaise || b.joinedAt.localeCompare(a.joinedAt));
}

export function filterCustomers(list: readonly CustomerSummary[], q: string): CustomerSummary[] {
  const needle = q.trim().toLowerCase();
  if (!needle) return [...list];
  return list.filter((c) => `${c.name} ${c.email} ${c.phone ?? ''}`.toLowerCase().includes(needle));
}

/** CSV for the artist's own use; fields starting with = + - @ are prefixed so a spreadsheet never runs them. */
export function customersCsv(list: readonly CustomerSummary[]): string {
  const cell = (v: string | number): string => {
    let s = String(v);
    if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const head = ['Name', 'Email', 'Phone', 'Orders', 'Spent (INR)', 'Last order', 'Email status'];
  const lines = list.map((c) =>
    [
      c.name,
      c.email,
      c.phone ?? '',
      c.orders,
      (c.spentPaise / 100).toFixed(2),
      c.lastOrderAt?.slice(0, 10) ?? '',
      c.emailStatus,
    ]
      .map(cell)
      .join(','),
  );
  return [head.join(','), ...lines].join('\n');
}
