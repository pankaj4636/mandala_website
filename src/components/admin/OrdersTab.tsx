import { useEffect, useState } from 'preact/hooks';
import { STATUS_LABEL } from '@/lib/account';
import { nextStatuses, ordersCsv, ORDER_STATUSES, type CsvOrder } from '@/lib/admin-orders';
import { formatINR } from '@/lib/money';
import type { OrderStatus } from '@/lib/order-state';
import type { TabProps } from './types';
import { EmptyState, StatusBadge } from './ui';

interface Row {
  id: string;
  number: string;
  status: OrderStatus;
  buyer_name: string;
  email: string;
  phone: string;
  total_paise: number;
  shipping_paise: number;
  discount_paise: number;
  shipping_address: { city?: string; state?: string; line1?: string; line2?: string; pincode?: string };
  courier: string | null;
  tracking_no: string | null;
  gift_note: string | null;
  created_at: string;
  order_items: { title_snapshot: string; qty: number; price_paise: number; coa_serial: string | null }[];
}

const SELECT =
  'id,number,status,buyer_name,email,phone,total_paise,shipping_paise,discount_paise,shipping_address,courier,tracking_no,gift_note,created_at,order_items(title_snapshot,qty,price_paise,coa_serial)';
const FIELD = 'rounded-image border border-hairline bg-canvas px-3 py-2 text-base';

export default function OrdersTab({ db }: TabProps) {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [filter, setFilter] = useState<OrderStatus | 'all'>('all');
  const [open, setOpen] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [courier, setCourier] = useState('');
  const [tracking, setTracking] = useState('');
  const [docs, setDocs] = useState<{
    invoice: string | null;
    certificates: { title: string; url: string }[];
  } | null>(null);

  const load = async () => {
    const { data, error } = await db
      .from('orders')
      .select(SELECT)
      .order('created_at', { ascending: false })
      .limit(300);
    if (error) return setMsg('Could not load orders.');
    setRows(data as unknown as Row[]);
  };
  useEffect(() => void load(), []);

  const shown = (rows ?? []).filter((r) => filter === 'all' || r.status === filter);
  const current = rows?.find((r) => r.id === open) ?? null;

  async function change(order: Row, to: OrderStatus) {
    setMsg(null);
    const session = (await db.auth.getSession()).data.session;
    const res = await fetch('/api/admin/order-status', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session?.access_token ?? ''}` },
      body: JSON.stringify({ orderId: order.id, to, courier, trackingNo: tracking }),
    });
    const body = (await res.json()) as { error?: string; emailed?: boolean };
    if (!res.ok) return setMsg(body.error ?? 'Could not change the status.');
    setMsg(
      to === 'shipped'
        ? body.emailed
          ? 'Marked shipped and the customer was emailed.'
          : 'Marked shipped. The email could not be sent, so tell the customer yourself.'
        : 'Status updated.',
    );
    await load();
  }

  async function documents(order: Row) {
    const session = (await db.auth.getSession()).data.session;
    const res = await fetch('/api/admin/order-links', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session?.access_token ?? ''}` },
      body: JSON.stringify({ orderId: order.id }),
    });
    setDocs(res.ok ? ((await res.json()) as NonNullable<typeof docs>) : null);
    if (!res.ok) setMsg('Could not load the documents.');
  }

  function download() {
    const csv: CsvOrder[] = shown.map((r) => ({
      number: r.number,
      createdAt: r.created_at,
      status: r.status,
      buyerName: r.buyer_name,
      email: r.email,
      phone: r.phone,
      totalPaise: r.total_paise,
      shippingPaise: r.shipping_paise,
      discountPaise: r.discount_paise,
      city: r.shipping_address.city ?? '',
      state: r.shipping_address.state ?? '',
      courier: r.courier,
      trackingNo: r.tracking_no,
    }));
    const url = URL.createObjectURL(new Blob([ordersCsv(csv)], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `orders-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  if (!rows) return <p>{msg ?? 'Loading…'}</p>;
  return (
    <div class="grid gap-4 lg:grid-cols-[1fr_1fr]">
      <section>
        <div class="flex flex-wrap items-center gap-2">
          <h1 class="text-2xl">Orders</h1>
          <select
            class={FIELD}
            value={filter}
            onChange={(e) => setFilter((e.currentTarget as HTMLSelectElement).value as OrderStatus | 'all')}
            aria-label="Filter by status"
          >
            <option value="all">All</option>
            {ORDER_STATUSES.map((s) => (
              <option key={s} value={s}>
                {STATUS_LABEL[s]}
              </option>
            ))}
          </select>
          <button class="btn btn-ghost ml-auto" onClick={download} disabled={shown.length === 0}>
            Download CSV
          </button>
        </div>
        {msg && (
          <p class="mt-2 text-sm" role="status">
            {msg}
          </p>
        )}
        <ul class="mt-3 divide-y divide-hairline border-y border-hairline">
          {shown.map((r) => (
            <li key={r.id}>
              <button
                class={`flex min-h-12 w-full items-center justify-between gap-3 px-3 py-3 text-left transition-colors hover:bg-surface ${open === r.id ? 'bg-surface shadow-[inset_3px_0_0_var(--color-gold)]' : ''}`}
                onClick={() => {
                  setOpen(r.id);
                  setDocs(null);
                }}
              >
                <span>
                  <strong>{r.number}</strong> · {r.buyer_name}
                  <br />
                  <span class="mt-1 flex items-center gap-2 text-sm text-muted">
                    {new Date(r.created_at).toLocaleDateString('en-IN')}
                    <StatusBadge status={r.status} label={STATUS_LABEL[r.status]} />
                  </span>
                </span>
                <span class="font-medium">{formatINR(r.total_paise)}</span>
              </button>
            </li>
          ))}
          {shown.length === 0 && <li class="py-6 text-muted">No orders.</li>}
        </ul>
      </section>
      {!current && (
        <div class="hidden lg:block">
          <EmptyState
            title="Select an order"
            hint="Its items, address, shipping and documents appear here."
          />
        </div>
      )}
      {current && (
        <section class="rounded-image border border-hairline bg-surface p-4" aria-live="polite">
          <h2 class="text-xl">
            {current.number}: {STATUS_LABEL[current.status]}
          </h2>
          <p class="mt-2">
            {current.buyer_name}
            <br />
            {current.email} · {current.phone}
          </p>
          <p class="mt-2 text-sm">
            {[
              current.shipping_address.line1,
              current.shipping_address.line2,
              current.shipping_address.city,
              current.shipping_address.state,
              current.shipping_address.pincode,
            ]
              .filter(Boolean)
              .join(', ')}
          </p>
          {current.gift_note && <p class="mt-2 text-sm italic">Gift note: {current.gift_note}</p>}
          <ul class="mt-3 text-sm">
            {current.order_items.map((i, n) => (
              <li key={n}>
                {i.qty} × {i.title_snapshot} ({formatINR(i.price_paise)})
                {i.coa_serial ? ` · COA ${i.coa_serial}` : ''}
              </li>
            ))}
          </ul>
          <p class="mt-2">Total {formatINR(current.total_paise)}</p>
          {current.tracking_no && (
            <p class="mt-1 text-sm">
              {current.courier}: {current.tracking_no}
            </p>
          )}
          {nextStatuses(current.status).includes('shipped') && (
            <div class="mt-3 grid gap-2 sm:grid-cols-2">
              <input
                class={FIELD}
                placeholder="Courier"
                value={courier}
                onInput={(e) => setCourier((e.currentTarget as HTMLInputElement).value)}
              />
              <input
                class={FIELD}
                placeholder="Tracking number"
                value={tracking}
                onInput={(e) => setTracking((e.currentTarget as HTMLInputElement).value)}
              />
            </div>
          )}
          <div class="mt-3 flex flex-wrap gap-2">
            {nextStatuses(current.status).map((s) => (
              <button key={s} class="btn btn-ghost" onClick={() => void change(current, s)}>
                Mark {STATUS_LABEL[s].toLowerCase()}
              </button>
            ))}
          </div>
          <button class="btn btn-ghost mt-3" onClick={() => void documents(current)}>
            Invoice and certificates
          </button>
          {docs && (
            <ul class="mt-2 text-sm">
              {docs.invoice && (
                <li>
                  <a class="underline" href={docs.invoice} target="_blank" rel="noopener">
                    Invoice (PDF)
                  </a>
                </li>
              )}
              {docs.certificates.map((c) => (
                <li key={c.url}>
                  <a class="underline" href={c.url} target="_blank" rel="noopener">
                    Certificate: {c.title}
                  </a>
                </li>
              ))}
              {!docs.invoice && docs.certificates.length === 0 && <li>No documents for this order yet.</li>}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}
