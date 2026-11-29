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
import { Loading, Note, PageHeader, StatusBadge } from './ui';

const FIELD = 'adm-input';

export default function CampaignsTab({ db }: TabProps) {
  const [rows, setRows] = useState<CampaignRow[] | null>(null);
  const [subs, setSubs] = useState<{ total: number; artworks: number; offers: number } | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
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
    setMsg(null);
    const plan = planOfferCampaign(form);
    if (!plan.ok) return setMsg(plan.error);
    setSaving(true);
    const { error } = await db.from('email_campaigns').insert(plan.row);
    setSaving(false);
    setMsg(error ? 'Could not schedule it.' : 'Scheduled. It sends within a few minutes of the chosen time.');
    if (error) return;
    setForm({ ...form, subject: '', when: '' });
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

  if (!rows || !subs) return <Loading />;
  const failed = msg !== null && !/^(Scheduled|Test sent|Cancelled)/.test(msg);
  return (
    <div class="grid max-w-5xl gap-6">
      <PageHeader
        title="Email campaigns"
        eyebrow="Marketing"
        sub={
          <>
            <strong>{subs.total}</strong> subscribers can be emailed (new artworks {subs.artworks}, offers{' '}
            {subs.offers}). Unsubscribed and bounced addresses are excluded automatically.
          </>
        }
      />
      {msg && <Note bad={failed}>{msg}</Note>}
      <section class="adm-card adm-pad adm-enter-2 grid gap-4" aria-labelledby="offer-campaign">
        <h2 id="offer-campaign" class="adm-h2">
          Email an offer
        </h2>
        <div class="grid gap-4 sm:grid-cols-2">
          <label class="adm-field">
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
          <label class="adm-field">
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
        </div>
        <label class="adm-field">
          Subject
          <input
            class={FIELD}
            value={form.subject}
            maxLength={120}
            onInput={(e) => setForm({ ...form, subject: e.currentTarget.value })}
          />
        </label>
        {form.segment === 'wishlist' && (
          <label class="adm-field">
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
        <label class="adm-field" style={{ maxWidth: '20rem' }}>
          Send at (India time, blank = as soon as possible)
          <input
            class={FIELD}
            type="datetime-local"
            value={form.when}
            onInput={(e) => setForm({ ...form, when: e.currentTarget.value })}
          />
        </label>
        <div>
          <button class="adm-btn adm-btn-primary" onClick={() => void create()} disabled={saving}>
            {saving ? 'Scheduling…' : 'Schedule'}
          </button>
        </div>
      </section>
      <section class="adm-enter-3 grid gap-3">
        <h2 class="adm-h2">Past and scheduled</h2>
        <div class="adm-table-wrap">
          <table class="adm-table">
            <thead>
              <tr>
                <th>Campaign</th>
                <th>When</th>
                <th>Status</th>
                <th>Sent</th>
                <th>Opened</th>
                <th>Clicked</th>
                <th>Orders</th>
                <th>
                  <span class="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((c) => {
                const r = reportLine(c);
                return (
                  <tr key={c.id}>
                    <td>
                      <strong>{c.subject}</strong>
                      <span class="adm-muted block">{KIND_LABEL[c.kind] ?? c.kind}</span>
                    </td>
                    <td class="adm-num whitespace-nowrap">
                      {new Date(c.scheduled_for).toLocaleString('en-IN', {
                        dateStyle: 'medium',
                        timeStyle: 'short',
                      })}
                    </td>
                    <td>
                      <StatusBadge status={c.status} />
                    </td>
                    <td class="adm-num">{r.sent}</td>
                    <td class="adm-num">{r.opened}</td>
                    <td class="adm-num">{r.clicked}</td>
                    <td class="adm-num">
                      {r.orders}
                      {r.revenuePaise > 0 ? ` (${formatINR(r.revenuePaise)})` : ''}
                    </td>
                    <td class="whitespace-nowrap">
                      <button class="adm-link" onClick={() => void sendTest(c.id)}>
                        Send test to me
                      </button>
                      {canCancel(c) && (
                        <button class="adm-link adm-link-danger" onClick={() => void cancel(c.id)}>
                          Cancel
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
              {rows.length === 0 && (
                <tr>
                  <td class="adm-muted" colSpan={8} style={{ textAlign: 'center', padding: '2rem' }}>
                    No campaigns yet. Publishing an artwork schedules one automatically.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
