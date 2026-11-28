import { useEffect, useState } from 'preact/hooks';
import { STATUS_LABEL } from '@/lib/account';
import { summarise, type Dashboard } from '@/lib/admin-dashboard';
import { formatINR } from '@/lib/money';
import type { OrderStatus } from '@/lib/order-state';
import type { TabProps } from './types';
import { StatusBadge } from './ui';

export default function DashboardTab({ db }: TabProps) {
  const [d, setD] = useState<Dashboard | null>(null);
  const [newRequests, setNewRequests] = useState(0);
  const [pendingReviews, setPendingReviews] = useState(0);
  const [issues, setIssues] = useState<{ id: string; detail: string; detected_at: string }[]>([]);

  async function resolve(id: string) {
    const note = window.prompt('What did you do about it? (saved with the record)');
    if (note === null) return;
    const { error } = await db
      .from('payment_mismatches')
      .update({ resolved_at: new Date().toISOString(), resolved_note: note.trim().slice(0, 500) })
      .eq('id', id);
    if (!error) setIssues((list) => list.filter((i) => i.id !== id));
  }

  useEffect(() => {
    void (async () => {
      const since = new Date(Date.now() - 62 * 86400_000).toISOString();
      const [orders, commissions, reviews, mismatches] = await Promise.all([
        db
          .from('orders')
          .select('status,total_paise,created_at,order_items(title_snapshot,qty,price_paise)')
          .gte('created_at', since)
          .limit(1000),
        db.from('commissions').select('id', { count: 'exact', head: true }).eq('status', 'new'),
        db.from('reviews').select('id', { count: 'exact', head: true }).eq('approved', false),
        db
          .from('payment_mismatches')
          .select('id,detail,detected_at')
          .is('resolved_at', null)
          .order('detected_at', { ascending: false })
          .limit(50),
      ]);
      setIssues((mismatches.data ?? []) as typeof issues);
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
    <div class="grid max-w-4xl gap-5">
      <h1 class="text-2xl">This month</h1>
      <div class="grid gap-3 sm:grid-cols-4">
        <div class={tile}>
          <p class="text-sm text-muted">Revenue</p>
          <p class="mt-1 text-3xl">{formatINR(d.revenuePaise)}</p>
        </div>
        <div class={tile}>
          <p class="text-sm text-muted">Paid orders</p>
          <p class="mt-1 text-3xl">{d.orderCount}</p>
        </div>
        <div class={tile}>
          <p class="text-sm text-muted">New commission requests</p>
          <p class="mt-1 text-3xl">{newRequests}</p>
        </div>
        <div class={tile}>
          <p class="text-sm text-muted">Reviews to approve</p>
          <p class="mt-1 text-3xl">{pendingReviews}</p>
        </div>
      </div>
      {issues.length > 0 && (
        <section class="rounded-image border border-[#a33a2a] p-4" role="alert">
          <h2 class="text-xl">Payments to check ({issues.length})</h2>
          <p class="text-sm text-muted">
            The nightly check found payments and orders that do not agree. Nothing was changed automatically.
          </p>
          <ul class="mt-2 grid gap-2">
            {issues.map((i) => (
              <li key={i.id} class="flex flex-wrap items-start justify-between gap-2 text-sm">
                <span>{i.detail}</span>
                <button class="underline" onClick={() => void resolve(i.id)}>
                  Mark resolved
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      <section>
        <h2 class="text-xl">Orders by status (last two months)</h2>
        <ul class="mt-2 flex flex-wrap gap-3 text-sm">
          {Object.entries(d.byStatus).map(([s, n]) => (
            <li key={s} class={`${tile} flex items-center gap-3 py-3`}>
              <StatusBadge status={s} label={STATUS_LABEL[s as OrderStatus] ?? s} />
              <strong class="text-lg">{n}</strong>
            </li>
          ))}
        </ul>
      </section>
      <section>
        <h2 class="text-xl">Top artworks this month</h2>
        {d.top.length === 0 ? (
          <p class="mt-2 text-muted">No sales yet this month.</p>
        ) : (
          <ol class="mt-2 divide-y divide-hairline rounded-image border border-hairline bg-surface">
            {d.top.map((t, i) => (
              <li key={t.title} class="flex items-center gap-3 px-4 py-3">
                <span class="w-5 text-sm text-muted">{i + 1}</span>
                <span class="flex-1">{t.title}</span>
                <span class="text-sm text-muted">{t.units} sold</span>
                <span class="w-24 text-right font-medium">{formatINR(t.revenuePaise)}</span>
              </li>
            ))}
          </ol>
        )}
      </section>
    </div>
  );
}
