import { useEffect, useState } from 'preact/hooks';
import {
  customersCsv,
  filterCustomers,
  summarizeCustomers,
  type CustomerRow,
  type CustomerSummary,
  type OrderLite,
  type SubscriberLite,
} from '@/lib/admin-customers';
import { formatINR } from '@/lib/money';
import { waLink } from '@/lib/whatsapp';
import type { TabProps } from './types';

const LABEL = {
  subscribed: 'Subscribed',
  unsubscribed: 'Unsubscribed',
  bounced: 'Bounced',
  not_subscribed: '—',
} as const;

export default function CustomersTab({ db }: TabProps) {
  const [all, setAll] = useState<CustomerSummary[] | null>(null);
  const [q, setQ] = useState('');
  const [msg, setMsg] = useState<string | null>(null);

  useEffect(() => {
    void (async () => {
      const [c, o, s] = await Promise.all([
        db
          .from('customers')
          .select('id,email,name,phone,created_at,deleted_at')
          .order('created_at', { ascending: false })
          .limit(2000),
        db.from('orders').select('email,status,total_paise,paid_at').not('paid_at', 'is', null).limit(10000),
        db
          .from('email_subscribers')
          .select('email,verified_at,unsubscribed_at,suppressed_reason')
          .limit(10000),
      ]);
      if (c.error || o.error || s.error) return setMsg('Could not load customers.');
      setAll(summarizeCustomers(c.data as CustomerRow[], o.data as OrderLite[], s.data as SubscriberLite[]));
    })();
  }, []);

  if (!all) return <p>{msg ?? 'Loading…'}</p>;
  const shown = filterCustomers(all, q);

  function download() {
    const url = URL.createObjectURL(new Blob([customersCsv(shown)], { type: 'text/csv' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'customers.csv';
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div class="grid max-w-5xl gap-4">
      <h1 class="text-2xl">Customers</h1>
      <div class="flex flex-wrap items-end gap-3">
        <label class="text-sm">
          Search
          <input
            class="bg-canvas block rounded-image border border-hairline px-3 py-2 text-base"
            value={q}
            placeholder="Name, email or phone"
            onInput={(e) => setQ(e.currentTarget.value)}
          />
        </label>
        <button class="btn btn-secondary" onClick={download}>
          Download CSV
        </button>
        <span class="text-sm text-muted">{shown.length} shown</span>
      </div>
      {msg && <p class="text-sm">{msg}</p>}
      <div class="overflow-x-auto">
        <table class="w-full text-left text-sm">
          <thead>
            <tr class="border-b border-hairline">
              <th class="py-2 pr-3">Customer</th>
              <th class="pr-3">Orders</th>
              <th class="pr-3">Spent</th>
              <th class="pr-3">Last order</th>
              <th class="pr-3">Email list</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {shown.slice(0, 300).map((c) => (
              <tr key={c.id} class="border-b border-hairline align-top">
                <td class="py-2 pr-3">
                  <strong>{c.name || c.email}</strong>
                  <br />
                  <span class="text-muted">{c.name ? c.email : ''}</span>
                </td>
                <td class="pr-3">{c.orders}</td>
                <td class="pr-3">{c.spentPaise ? formatINR(c.spentPaise) : '—'}</td>
                <td class="pr-3">
                  {c.lastOrderAt ? new Date(c.lastOrderAt).toLocaleDateString('en-IN') : '—'}
                </td>
                <td class="pr-3">{LABEL[c.emailStatus]}</td>
                <td>
                  {c.phone && (
                    <a class="underline" href={waLink(c.phone, '')} target="_blank" rel="noreferrer">
                      WhatsApp
                    </a>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
