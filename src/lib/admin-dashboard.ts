/** Dashboard numbers (FR-AD-08). Pure: summarises rows the tab already loaded, so the figures match the orders list. */
export interface DashOrder {
  status: string;
  totalPaise: number;
  createdAt: string;
  items: { title: string; qty: number; pricePaise: number }[];
}

const COUNTED = new Set(['paid', 'packed', 'shipped', 'delivered']);
/** a calendar month in India time, which is what the artist thinks in */
const istMonth = (iso: string) =>
  new Date(new Date(iso).getTime() + 5.5 * 3600_000).toISOString().slice(0, 7);

export interface Dashboard {
  revenuePaise: number;
  orderCount: number;
  byStatus: Record<string, number>;
  top: { title: string; units: number; revenuePaise: number }[];
}

export function summarise(orders: readonly DashOrder[], now = new Date(), topN = 5): Dashboard {
  const month = istMonth(now.toISOString());
  const byStatus: Record<string, number> = {};
  const art = new Map<string, { units: number; revenuePaise: number }>();
  let revenue = 0;
  let count = 0;
  for (const o of orders) {
    byStatus[o.status] = (byStatus[o.status] ?? 0) + 1;
    if (!COUNTED.has(o.status) || istMonth(o.createdAt) !== month) continue;
    revenue += o.totalPaise;
    count++;
    for (const i of o.items) {
      const t = i.title.replace(/\s+—\s+(Original|.*print)$/i, '');
      const cur = art.get(t) ?? { units: 0, revenuePaise: 0 };
      art.set(t, { units: cur.units + i.qty, revenuePaise: cur.revenuePaise + i.pricePaise * i.qty });
    }
  }
  const top = [...art.entries()]
    .map(([title, v]) => ({ title, ...v }))
    .sort((a, b) => b.revenuePaise - a.revenuePaise || a.title.localeCompare(b.title))
    .slice(0, topN);
  return { revenuePaise: revenue, orderCount: count, byStatus, top };
}
