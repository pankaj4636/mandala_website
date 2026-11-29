import { useEffect, useState } from 'preact/hooks';
import { STATUS_LABEL } from '@/lib/account';
import { summarise, type Dashboard } from '@/lib/admin-dashboard';
import { formatINR } from '@/lib/money';
import type { OrderStatus } from '@/lib/order-state';
import type { TabProps } from './types';
import { Loading, Note, PageHeader, StatusBadge } from './ui';

export default function DashboardTab({ db }: TabProps) {
  const [d, setD] = useState<Dashboard | null>(null);
  const [newRequests, setNewRequests] = useState(0);
  const [pendingReviews, setPendingReviews] = useState(0);
  const [issues, setIssues] = useState<{ id: string; detail: string; detected_at: string }[]>([]);
  const [error, setError] = useState<string | null>(null);

  async function resolve(id: string) {
    const note = window.prompt('What did you do about it? (saved with the record)');
    if (note === null) return;
    const { error } = await db
      .from('payment_mismatches')
      .update({ resolved_at: new Date().toISOString(), resolved_note: note.trim().slice(0, 500) })
      .eq('id', id);
    if (error) return setError('Could not mark that as resolved. Try again.');
    setIssues((list) => list.filter((i) => i.id !== id));
  }

  useEffect(() => {
    void (async () => {
      try {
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
        if (orders.error) setError('Could not load the orders for this dashboard.');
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
              items: (o.order_items ?? []).map((i) => ({
                title: i.title_snapshot,
                qty: i.qty,
                pricePaise: i.price_paise,
              })),
            })),
          ),
        );
        setNewRequests(commissions.count ?? 0);
        setPendingReviews(reviews.count ?? 0);
      } catch {
        setError('Could not load the dashboard. Check your connection and reload.');
      }
    })();
  }, []);

  if (!d) return error ? <Note bad>{error}</Note> : <Loading rows={2} />;
  const topMax = Math.max(1, ...d.top.map((t) => t.revenuePaise));
  const month = new Date().toLocaleDateString('en-IN', {
    month: 'long',
    year: 'numeric',
    timeZone: 'Asia/Kolkata',
  });
  return (
    <div class="grid max-w-5xl gap-8">
      <PageHeader title="This month" eyebrow={month} sub="How the studio is doing right now." />
      {error && <Note bad>{error}</Note>}
      <div class="adm-enter-2 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div class="adm-stat">
          <p class="adm-stat-label">Revenue</p>
          <p class="adm-stat-value">{formatINR(d.revenuePaise)}</p>
        </div>
        <div class="adm-stat">
          <p class="adm-stat-label">Paid orders</p>
          <p class="adm-stat-value">{d.orderCount}</p>
        </div>
        <div class="adm-stat">
          <p class="adm-stat-label">New commission requests</p>
          <p class="adm-stat-value">{newRequests}</p>
        </div>
        <div class="adm-stat">
          <p class="adm-stat-label">Reviews to approve</p>
          <p class="adm-stat-value">{pendingReviews}</p>
        </div>
      </div>
      {issues.length > 0 && (
        <section
          class="adm-note adm-note-alert"
          style={{ display: 'block', padding: '1.1rem 1.25rem' }}
          role="alert"
        >
          <h2 class="adm-h2">Payments to check ({issues.length})</h2>
          <p class="adm-muted adm-small" style={{ margin: '0.25rem 0 0' }}>
            The nightly check found payments and orders that do not agree. Nothing was changed automatically.
          </p>
          <ul class="mt-3 grid gap-2">
            {issues.map((i) => (
              <li
                key={i.id}
                class="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-white px-3 py-2 text-sm"
                style={{ border: '1px solid var(--a-line)' }}
              >
                <span>{i.detail}</span>
                <button class="adm-btn adm-btn-secondary adm-btn-sm" onClick={() => void resolve(i.id)}>
                  Mark resolved
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      <section class="adm-enter-3 grid gap-3">
        <h2 class="adm-h2">Orders by status</h2>
        <p class="adm-muted adm-small" style={{ margin: '-0.5rem 0 0' }}>
          Last two months
        </p>
        {Object.keys(d.byStatus).length === 0 ? (
          <p class="adm-muted">No orders yet.</p>
        ) : (
          <ul class="flex flex-wrap gap-3">
            {Object.entries(d.byStatus).map(([s, n]) => (
              <li key={s} class="adm-card flex items-center gap-3 px-4 py-3">
                <StatusBadge status={s} label={STATUS_LABEL[s as OrderStatus] ?? s} />
                <strong class="adm-num" style={{ fontSize: '1.25rem' }}>
                  {n}
                </strong>
              </li>
            ))}
          </ul>
        )}
      </section>
      <section class="grid gap-3">
        <h2 class="adm-h2">Top artworks this month</h2>
        {d.top.length === 0 ? (
          <p class="adm-muted">No sales yet this month.</p>
        ) : (
          <ol class="adm-list">
            {d.top.map((t, i) => (
              <li key={t.title} class="relative flex items-center gap-4 px-5 py-4">
                <span
                  class="adm-tone-quiet grid size-8 shrink-0 place-items-center rounded-full text-sm font-semibold"
                  style={{ color: 'var(--a-ink)' }}
                >
                  {i + 1}
                </span>
                <span class="min-w-0 flex-1">
                  <span class="block truncate font-medium" style={{ color: 'var(--a-ink)' }}>
                    {t.title}
                  </span>
                  <span
                    class="mt-2 block h-1.5 overflow-hidden rounded-full"
                    style={{ background: '#efebe3' }}
                    aria-hidden="true"
                  >
                    <span
                      class="block h-full rounded-full"
                      style={{
                        width: `${Math.max(4, Math.round((t.revenuePaise / topMax) * 100))}%`,
                        background: 'linear-gradient(90deg, var(--a-gold), #d9b564)',
                      }}
                    />
                  </span>
                </span>
                <span class="adm-muted adm-small whitespace-nowrap">{t.units} sold</span>
                <span class="adm-amount w-28 text-right">{formatINR(t.revenuePaise)}</span>
              </li>
            ))}
          </ol>
        )}
      </section>
    </div>
  );
}
