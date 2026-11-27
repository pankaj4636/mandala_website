import { useEffect, useState } from 'preact/hooks';
import { STATUS_LABEL } from '@/lib/account';
import { summarise, type Dashboard } from '@/lib/admin-dashboard';
import { formatINR } from '@/lib/money';
import type { OrderStatus } from '@/lib/order-state';
import type { TabProps } from './types';

export default function DashboardTab({ db }: TabProps) {
  const [d, setD] = useState<Dashboard | null>(null);
  const [newRequests, setNewRequests] = useState(0);
  const [pendingReviews, setPendingReviews] = useState(0);

  useEffect(() => {
    void (async () => {
      const since = new Date(Date.now() - 62 * 86400_000).toISOString();
      const [orders, commissions, reviews] = await Promise.all([
        db
          .from('orders')
          .select('status,total_paise,created_at,order_items(title_snapshot,qty,price_paise)')
          .gte('created_at', since)
          .limit(1000),
        db.from('commissions').select('id', { count: 'exact', head: true }).eq('status', 'new'),
        db.from('reviews').select('id', { count: 'exact', head: true }).eq('approved', false),
      ]);
      type R = {
        status: string;
        total_paise: number;
        created_at: string;
        order_items: { title_snapshot: string; qty: number; price_paise: number }[];
      };
      setD(
        summarise(
          ((orders.data ?? []) as R[]).map((o) => ({
            status: o.status,
            totalPaise: o.total_paise,
            createdAt: o.created_at,
            items: o.order_items.map((i) => ({
              title: i.title_snapshot,
              qty: i.qty,
              pricePaise: i.price_paise,
            })),
          })),
        ),
      );
      setNewRequests(commissions.count ?? 0);
      setPendingReviews(reviews.count ?? 0);
    })();
  }, []);

  if (!d) return <p>Loading…</p>;
  const tile = 'rounded-image border border-hairline bg-surface p-4';
  return (
    <div class="grid max-w-4xl gap-4">
      <h1 class="text-2xl">This month</h1>
      <div class="grid gap-3 sm:grid-cols-4">
        <div class={tile}>
          <p class="text-sm text-muted">Revenue</p>
          <p class="text-2xl">{formatINR(d.revenuePaise)}</p>
        </div>
        <div class={tile}>
          <p class="text-sm text-muted">Paid orders</p>
          <p class="text-2xl">{d.orderCount}</p>
        </div>
        <div class={tile}>
          <p class="text-sm text-muted">New commission requests</p>
          <p class="text-2xl">{newRequests}</p>
        </div>
        <div class={tile}>
          <p class="text-sm text-muted">Reviews to approve</p>
          <p class="text-2xl">{pendingReviews}</p>
        </div>
      </div>
      <section>
        <h2 class="text-xl">Orders by status (last two months)</h2>
        <ul class="mt-2 flex flex-wrap gap-3 text-sm">
          {Object.entries(d.byStatus).map(([s, n]) => (
            <li key={s} class={tile}>
              {STATUS_LABEL[s as OrderStatus] ?? s}: <strong>{n}</strong>
            </li>
          ))}
        </ul>
      </section>
      <section>
        <h2 class="text-xl">Top artworks this month</h2>
        {d.top.length === 0 ? (
          <p class="mt-2 text-muted">No sales yet this month.</p>
        ) : (
          <ol class="mt-2 list-decimal pl-5">
            {d.top.map((t) => (
              <li key={t.title}>
                {t.title}: {t.units} sold, {formatINR(t.revenuePaise)}
              </li>
            ))}
          </ol>
        )}
      </section>
    </div>
  );
}
