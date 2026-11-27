import { useEffect, useState } from 'preact/hooks';
import { KIND_LABEL, canCancel, reportLine, type CampaignRow } from '@/lib/admin-campaigns';
import { formatINR } from '@/lib/money';
import type { TabProps } from './types';

export default function CampaignsTab({ db }: TabProps) {
  const [rows, setRows] = useState<CampaignRow[] | null>(null);
  const [subs, setSubs] = useState<{ total: number; artworks: number; offers: number } | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  const load = async () => {
    const [c, a, art, off] = await Promise.all([
      db.from('email_campaigns').select('*').order('scheduled_for', { ascending: false }).limit(100),
      db.from('email_audience').select('subscriber_id', { count: 'exact', head: true }),
      db
        .from('email_audience')
        .select('subscriber_id', { count: 'exact', head: true })
        .eq('new_artworks', true),
      db.from('email_audience').select('subscriber_id', { count: 'exact', head: true }).eq('offers', true),
    ]);
    setRows((c.data ?? []) as CampaignRow[]);
    setSubs({ total: a.count ?? 0, artworks: art.count ?? 0, offers: off.count ?? 0 });
  };
  useEffect(() => void load(), []);

  async function cancel(id: string) {
    const { error } = await db
      .from('email_campaigns')
      .update({ status: 'cancelled' })
      .eq('id', id)
      .eq('status', 'scheduled');
    setMsg(error ? 'Could not cancel.' : 'Cancelled.');
    await load();
  }

  if (!rows || !subs) return <p>Loading…</p>;
  return (
    <div class="grid max-w-4xl gap-4">
      <h1 class="text-2xl">Email campaigns</h1>
      <p class="text-sm text-muted">
        Subscribers who can be emailed: <strong>{subs.total}</strong> (new artworks {subs.artworks}, offers{' '}
        {subs.offers}). Unsubscribed and bounced addresses are excluded automatically.
      </p>
      {msg && (
        <p class="text-sm" role="status">
          {msg}
        </p>
      )}
      <div class="overflow-x-auto">
        <table class="w-full text-left text-sm">
          <thead>
            <tr class="border-b border-hairline">
              <th class="py-2 pr-3">Campaign</th>
              <th class="pr-3">When</th>
              <th class="pr-3">Status</th>
              <th class="pr-3">Sent</th>
              <th class="pr-3">Opened</th>
              <th class="pr-3">Clicked</th>
              <th class="pr-3">Orders</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {rows.map((c) => {
              const r = reportLine(c);
              return (
                <tr key={c.id} class="border-b border-hairline align-top">
                  <td class="py-2 pr-3">
                    <strong>{c.subject}</strong>
                    <br />
                    <span class="text-muted">{KIND_LABEL[c.kind] ?? c.kind}</span>
                  </td>
                  <td class="pr-3">
                    {new Date(c.scheduled_for).toLocaleString('en-IN', {
                      dateStyle: 'medium',
                      timeStyle: 'short',
                    })}
                  </td>
                  <td class="pr-3">{c.status}</td>
                  <td class="pr-3">{r.sent}</td>
                  <td class="pr-3">{r.opened}</td>
                  <td class="pr-3">{r.clicked}</td>
                  <td class="pr-3">
                    {r.orders}
                    {r.revenuePaise > 0 ? ` (${formatINR(r.revenuePaise)})` : ''}
                  </td>
                  <td>
                    {canCancel(c) && (
                      <button class="underline" onClick={() => void cancel(c.id)}>
                        Cancel
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
            {rows.length === 0 && (
              <tr>
                <td class="py-6 text-muted" colSpan={8}>
                  No campaigns yet. Publishing an artwork schedules one automatically.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
