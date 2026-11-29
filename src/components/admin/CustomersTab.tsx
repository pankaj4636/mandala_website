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
import { Loading, Note, PageHeader } from './ui';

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

  if (!all) return msg ? <Note bad>{msg}</Note> : <Loading />;
  const shown = filterCustomers(all, q);

  function download() {
    const url = URL.createObjectURL(
      new Blob(['\uFEFF', customersCsv(shown)], { type: 'text/csv;charset=utf-8' }),
    );
    const a = document.createElement('a');
    a.href = url;
    a.download = 'customers.csv';
    a.click();
    URL.revokeObjectURL(url);
  }

  const EMAIL_TONE = {
    subscribed: 'adm-tone-good',
    unsubscribed: 'adm-tone-quiet',
    bounced: 'adm-tone-bad',
    not_subscribed: '',
  } as const;
  return (
    <div class="grid max-w-5xl gap-6">
      <PageHeader title="Customers" eyebrow="People" sub={`${shown.length} shown`}>
        <button class="adm-btn adm-btn-secondary" onClick={download} disabled={shown.length === 0}>
          Download CSV
        </button>
      </PageHeader>
      <label class="adm-field adm-enter-2" style={{ maxWidth: '24rem' }}>
        Search
        <input
          class="adm-input"
          type="search"
          value={q}
          placeholder="Name, email or phone"
          onInput={(e) => setQ(e.currentTarget.value)}
        />
      </label>
      {msg && <Note bad>{msg}</Note>}
      <div class="adm-table-wrap adm-enter-3">
        <table class="adm-table">
          <thead>
            <tr>
              <th>Customer</th>
              <th>Orders</th>
              <th>Spent</th>
              <th>Last order</th>
              <th>Email list</th>
              <th>
                <span class="sr-only">Contact</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {shown.slice(0, 300).map((c) => (
              <tr key={c.id}>
                <td>
                  <strong>{c.name || c.email}</strong>
                  {c.name && <span class="adm-muted block">{c.email}</span>}
                </td>
                <td class="adm-num">{c.orders}</td>
                <td class="adm-num">{c.spentPaise ? formatINR(c.spentPaise) : '—'}</td>
                <td class="adm-num">
                  {c.lastOrderAt ? new Date(c.lastOrderAt).toLocaleDateString('en-IN') : '—'}
                </td>
                <td>
                  {c.emailStatus === 'not_subscribed' ? (
                    <span class="adm-muted">—</span>
                  ) : (
                    <span class={`adm-badge ${EMAIL_TONE[c.emailStatus]}`}>{LABEL[c.emailStatus]}</span>
                  )}
                </td>
                <td>
                  {c.phone && (
                    <a class="adm-link" href={waLink(c.phone, '')} target="_blank" rel="noreferrer">
                      WhatsApp
                    </a>
                  )}
                </td>
              </tr>
            ))}
            {shown.length === 0 && (
              <tr>
                <td colSpan={6} class="adm-muted" style={{ textAlign: 'center', padding: '2rem' }}>
                  No customers match.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {shown.length > 300 && (
        <p class="adm-muted adm-small">
          Showing the first 300 of {shown.length}. Search to narrow the list, or download the CSV for
          everyone.
        </p>
      )}
    </div>
  );
}
