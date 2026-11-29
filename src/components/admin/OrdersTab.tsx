import { useEffect, useState } from 'preact/hooks';
import { STATUS_LABEL } from '@/lib/account';
import { nextStatuses, ordersCsv, ORDER_STATUSES, type CsvOrder } from '@/lib/admin-orders';
import { formatINR } from '@/lib/money';
import type { OrderStatus } from '@/lib/order-state';
import type { TabProps } from './types';
import { EmptyState, Loading, Note, PageHeader, StatusBadge } from './ui';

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
const FIELD = 'adm-input';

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
    setCourier('');
    setTracking('');
    await load();
  }

  async function documents(order: Row) {
    setMsg(null);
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
    const url = URL.createObjectURL(new Blob(['\uFEFF', ordersCsv(csv)], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `orders-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  if (!rows) return msg ? <Note bad>{msg}</Note> : <Loading />;
  const select = (r: Row) => {
    setOpen(r.id);
    setDocs(null);
    setMsg(null);
    // shipping details belong to one order: never carry them over to the next one
    setCourier('');
    setTracking('');
  };
  return (
    <div class="grid gap-6">
      <PageHeader
        title="Orders"
        eyebrow="Sales"
        sub={`${shown.length} ${shown.length === 1 ? 'order' : 'orders'}${filter === 'all' ? '' : ` · ${STATUS_LABEL[filter]}`}`}
      >
        <select
          class={`${FIELD} adm-input-auto`}
          value={filter}
          onChange={(e) => setFilter((e.currentTarget as HTMLSelectElement).value as OrderStatus | 'all')}
          aria-label="Filter by status"
        >
          <option value="all">All statuses</option>
          {ORDER_STATUSES.map((s) => (
            <option key={s} value={s}>
              {STATUS_LABEL[s]}
            </option>
          ))}
        </select>
        <button class="adm-btn adm-btn-secondary" onClick={download} disabled={shown.length === 0}>
          Download CSV
        </button>
      </PageHeader>
      {msg && <Note>{msg}</Note>}
      <div class="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <ul class="adm-list adm-enter-2">
          {shown.map((r) => (
            <li key={r.id}>
              <button class="adm-row" aria-pressed={open === r.id} onClick={() => select(r)}>
                <span class="min-w-0">
                  <span class="adm-row-title">
                    {r.number}{' '}
                    <span class="adm-muted" style={{ fontWeight: 400 }}>
                      · {r.buyer_name}
                    </span>
                  </span>
                  <span class="adm-row-meta">
                    {new Date(r.created_at).toLocaleDateString('en-IN')}
                    <StatusBadge status={r.status} label={STATUS_LABEL[r.status]} />
                  </span>
                </span>
                <span class="adm-amount">{formatINR(r.total_paise)}</span>
              </button>
            </li>
          ))}
          {shown.length === 0 && <li class="adm-muted px-5 py-8 text-center">No orders.</li>}
        </ul>
        <div class="adm-sticky">
          {!current && (
            <div class="hidden lg:block">
              <EmptyState
                title="Select an order"
                hint="Its items, address, shipping and documents appear here."
              />
            </div>
          )}
          {current && (
            <section key={current.id} class="adm-card adm-pad adm-enter grid gap-5" aria-live="polite">
              <div class="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p class="adm-eyebrow">Order</p>
                  <h2 class="adm-h2">{current.number}</h2>
                </div>
                <StatusBadge status={current.status} label={STATUS_LABEL[current.status]} />
              </div>
              <div class="grid gap-1 text-sm">
                <strong>{current.buyer_name}</strong>
                <span class="adm-muted">
                  {current.email} · {current.phone}
                </span>
                <span class="mt-1">
                  {[
                    current.shipping_address.line1,
                    current.shipping_address.line2,
                    current.shipping_address.city,
                    current.shipping_address.state,
                    current.shipping_address.pincode,
                  ]
                    .filter(Boolean)
                    .join(', ')}
                </span>
                {current.gift_note && (
                  <span class="adm-muted mt-1 italic">Gift note: {current.gift_note}</span>
                )}
              </div>
              <hr class="adm-divider" />
              <ul class="grid gap-2 text-sm">
                {current.order_items.map((i, n) => (
                  <li key={n} class="flex items-start justify-between gap-3">
                    <span>
                      {i.qty} × {i.title_snapshot}
                      {i.coa_serial ? <span class="adm-muted"> · COA {i.coa_serial}</span> : ''}
                    </span>
                    <span class="adm-num">{formatINR(i.price_paise)}</span>
                  </li>
                ))}
              </ul>
              <div
                class="flex items-center justify-between border-t pt-3"
                style={{ borderColor: 'var(--a-line)' }}
              >
                <span class="adm-muted text-sm">Total</span>
                <span class="adm-amount" style={{ fontSize: '1.25rem' }}>
                  {formatINR(current.total_paise)}
                </span>
              </div>
              {current.tracking_no && (
                <p class="adm-muted m-0 text-sm">
                  {current.courier}: <strong>{current.tracking_no}</strong>
                </p>
              )}
              {nextStatuses(current.status).includes('shipped') && (
                <div class="grid gap-3 sm:grid-cols-2">
                  <input
                    class={FIELD}
                    style={{ marginTop: 0 }}
                    placeholder="Courier"
                    aria-label="Courier"
                    value={courier}
                    onInput={(e) => setCourier((e.currentTarget as HTMLInputElement).value)}
                  />
                  <input
                    class={FIELD}
                    style={{ marginTop: 0 }}
                    placeholder="Tracking number"
                    aria-label="Tracking number"
                    value={tracking}
                    onInput={(e) => setTracking((e.currentTarget as HTMLInputElement).value)}
                  />
                </div>
              )}
              <div class="flex flex-wrap gap-2">
                {nextStatuses(current.status).map((s) => (
                  <button
                    key={s}
                    class={`adm-btn ${s === 'cancelled' || s === 'refunded' ? 'adm-btn-danger' : 'adm-btn-primary'}`}
                    onClick={() => {
                      if (
                        (s === 'cancelled' || s === 'refunded') &&
                        !confirm(`Mark order ${current.number} as ${STATUS_LABEL[s].toLowerCase()}?`)
                      )
                        return;
                      void change(current, s);
                    }}
                  >
                    Mark {STATUS_LABEL[s].toLowerCase()}
                  </button>
                ))}
                <button class="adm-btn adm-btn-secondary" onClick={() => void documents(current)}>
                  Invoice and certificates
                </button>
              </div>
              {docs && (
                <ul class="grid gap-1 text-sm">
                  {docs.invoice && (
                    <li>
                      <a class="adm-link" href={docs.invoice} target="_blank" rel="noopener">
                        Invoice (PDF)
                      </a>
                    </li>
                  )}
                  {docs.certificates.map((c) => (
                    <li key={c.url}>
                      <a class="adm-link" href={c.url} target="_blank" rel="noopener">
                        Certificate: {c.title}
                      </a>
                    </li>
                  ))}
                  {!docs.invoice && docs.certificates.length === 0 && (
                    <li class="adm-muted">No documents for this order yet.</li>
                  )}
                </ul>
              )}
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
