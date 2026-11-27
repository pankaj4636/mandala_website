import { useEffect, useState } from 'preact/hooks';
import {
  KIND_LABEL,
  SEGMENTS,
  canCancel,
  planOfferCampaign,
  reportLine,
  type CampaignRow,
  type OfferCampaignForm,
} from '@/lib/admin-campaigns';
import { formatINR } from '@/lib/money';
import type { TabProps } from './types';

const FIELD = 'w-full rounded-image border border-hairline bg-canvas px-3 py-2 text-base';

export default function CampaignsTab({ db }: TabProps) {
  const [rows, setRows] = useState<CampaignRow[] | null>(null);
  const [subs, setSubs] = useState<{ total: number; artworks: number; offers: number } | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [offers, setOffers] = useState<{ id: string; name: string; code: string | null }[]>([]);
  const [arts, setArts] = useState<{ id: string; title: string }[]>([]);
  const [form, setForm] = useState<OfferCampaignForm>({
    offerId: '',
    subject: '',
    segment: 'all_opted_in',
    wishlistArtworkId: '',
    when: '',
  });

  async function create() {
    const plan = planOfferCampaign(form);
    if (!plan.ok) return setMsg(plan.error);
    const { error } = await db.from('email_campaigns').insert(plan.row);
    setMsg(error ? 'Could not schedule it.' : 'Scheduled. It sends within a few minutes of the chosen time.');
    if (!error) setForm({ ...form, subject: '', when: '' });
    await load();
  }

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
    const [o, a2] = await Promise.all([
      db
        .from('offers')
        .select('id,name,code')
        .eq('active', true)
        .order('created_at', { ascending: false })
        .limit(100),
      db.from('artworks').select('id,title').eq('status', 'published').order('title').limit(300),
    ]);
    setOffers((o.data ?? []) as typeof offers);
    setArts((a2.data ?? []) as typeof arts);
    setRows((c.data ?? []) as CampaignRow[]);
    setSubs({ total: a.count ?? 0, artworks: art.count ?? 0, offers: off.count ?? 0 });
  };
  useEffect(() => void load(), []);

  async function sendTest(id: string) {
    setMsg(null);
    const session = (await db.auth.getSession()).data.session;
    const res = await fetch('/api/admin/campaign-test', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session?.access_token ?? ''}` },
      body: JSON.stringify({ campaignId: id }),
    });
    const body = (await res.json()) as { error?: string; sentTo?: string };
    setMsg(res.ok ? `Test sent to ${body.sentTo ?? 'you'}.` : (body.error ?? 'Could not send the test.'));
  }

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
      <section class="grid gap-3 rounded-image border border-hairline p-4" aria-labelledby="offer-campaign">
        <h2 id="offer-campaign" class="text-lg">
          Email an offer
        </h2>
        <label class="text-sm">
          Offer
          <select
            class={FIELD}
            value={form.offerId}
            onChange={(e) => setForm({ ...form, offerId: e.currentTarget.value })}
          >
            <option value="">Choose…</option>
            {offers.map((o) => (
              <option key={o.id} value={o.id}>
                {o.name}
                {o.code ? ` (${o.code})` : ' (automatic)'}
              </option>
            ))}
          </select>
        </label>
        <label class="text-sm">
          Subject
          <input
            class={FIELD}
            value={form.subject}
            maxLength={120}
            onInput={(e) => setForm({ ...form, subject: e.currentTarget.value })}
          />
        </label>
        <label class="text-sm">
          Send to
          <select
            class={FIELD}
            value={form.segment}
            onChange={(e) => setForm({ ...form, segment: e.currentTarget.value })}
          >
            {SEGMENTS.map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </select>
        </label>
        {form.segment === 'wishlist' && (
          <label class="text-sm">
            Artwork
            <select
              class={FIELD}
              value={form.wishlistArtworkId}
              onChange={(e) => setForm({ ...form, wishlistArtworkId: e.currentTarget.value })}
            >
              <option value="">Choose…</option>
              {arts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.title}
                </option>
              ))}
            </select>
          </label>
        )}
        <label class="text-sm">
          Send at (India time, blank = as soon as possible)
          <input
            class={FIELD}
            type="datetime-local"
            value={form.when}
            onInput={(e) => setForm({ ...form, when: e.currentTarget.value })}
          />
        </label>
        <button class="btn btn-primary justify-self-start" onClick={() => void create()}>
          Schedule
        </button>
      </section>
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
                  <td class="whitespace-nowrap">
                    <button class="mr-3 underline" onClick={() => void sendTest(c.id)}>
                      Send test to me
                    </button>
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
