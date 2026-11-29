import { useEffect, useState } from 'preact/hooks';
import {
  EMPTY_OFFER,
  OFFER_KINDS,
  OFFER_SCOPES,
  formFromOffer,
  generateCodes,
  planOffer,
  type OfferForm,
  type OfferRow,
} from '@/lib/admin-offers';
import type { TabProps } from './types';
import { Badge, EmptyState, Loading, Note, PageHeader } from './ui';

interface ListRow extends OfferRow {
  id: string;
}
interface Opt {
  id: string;
  label: string;
}

const FIELD = 'adm-input';

export default function OffersTab({ db }: TabProps) {
  const [rows, setRows] = useState<ListRow[] | null>(null);
  const [form, setForm] = useState<OfferForm | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const [msg, setMsg] = useState<string | null>(null);
  const [opts, setOpts] = useState<{ artworks: Opt[]; series: Opt[]; collections: Opt[] }>({
    artworks: [],
    series: [],
    collections: [],
  });
  const [batch, setBatch] = useState({ count: '10', prefix: 'THANKS', percent: '10', days: '30', email: '' });
  const [codes, setCodes] = useState<string[]>([]);

  const load = async () => {
    const { data } = await db.from('offers').select('*').order('created_at', { ascending: false }).limit(200);
    setRows((data ?? []) as unknown as ListRow[]);
  };
  useEffect(() => {
    void load();
    void Promise.all([
      db.from('artworks').select('id,title').order('title'),
      db.from('series').select('id,name').order('name'),
      db.from('collections').select('id,name').order('name'),
    ]).then(([a, s, c]) =>
      setOpts({
        artworks: ((a.data ?? []) as { id: string; title: string }[]).map((x) => ({
          id: x.id,
          label: x.title,
        })),
        series: ((s.data ?? []) as { id: string; name: string }[]).map((x) => ({ id: x.id, label: x.name })),
        collections: ((c.data ?? []) as { id: string; name: string }[]).map((x) => ({
          id: x.id,
          label: x.name,
        })),
      }),
    );
  }, []);

  const set = <K extends keyof OfferForm>(k: K, v: OfferForm[K]) =>
    setForm((f) => (f ? { ...f, [k]: v } : f));

  async function save() {
    if (!form) return;
    const plan = planOffer(form);
    if (!plan.ok) return setErrors(plan.errors);
    setErrors([]);
    const { error } = editingId
      ? await db.from('offers').update(plan.row).eq('id', editingId)
      : await db.from('offers').insert(plan.row);
    if (error)
      return setErrors([
        error.message.includes('duplicate') ? 'That code is already used.' : 'Could not save the offer.',
      ]);
    setForm(null);
    setMsg('Offer saved. Automatic offers show on the site after the next rebuild.');
    const session = (await db.auth.getSession()).data.session;
    void fetch('/api/admin/rebuild', {
      method: 'POST',
      headers: { Authorization: `Bearer ${session?.access_token ?? ''}` },
    });
    await load();
  }

  async function makeCodes() {
    setMsg(null);
    const percent = Number(batch.percent);
    const days = Number(batch.days);
    if (!Number.isInteger(percent) || percent < 1 || percent > 100)
      return setMsg('Percentage must be 1 to 100.');
    if (!Number.isInteger(days) || days < 1 || days > 365) return setMsg('Validity must be 1 to 365 days.');
    const howMany = Number(batch.count);
    if (!batch.email.trim() && (!Number.isInteger(howMany) || howMany < 1 || howMany > 200))
      return setMsg('How many codes must be a whole number from 1 to 200.');
    let customerId: string | null = null;
    if (batch.email.trim()) {
      const c = await db
        .from('customers')
        .select('id')
        .eq('email', batch.email.trim().toLowerCase())
        .maybeSingle();
      customerId = (c.data as { id: string } | null)?.id ?? null;
      if (!customerId) return setMsg('No customer with that email. They need an account or an order first.');
    }
    const list = generateCodes(customerId ? 1 : howMany, batch.prefix);
    const ends = new Date(Date.now() + days * 86400_000).toISOString();
    const { error } = await db.from('offers').insert(
      list.map((code) => ({
        name: `Personal code ${code}`,
        code,
        kind: 'percent',
        value: percent,
        scope: 'all',
        include_originals: false,
        max_uses: 1,
        per_customer_limit: 1,
        customer_id: customerId,
        ends_at: ends,
        show_badge: false,
        active: true,
      })),
    );
    if (error) return setMsg('Could not create the codes.');
    setCodes(list);
    setMsg(`${list.length} ${list.length === 1 ? 'code' : 'codes'} created. Copy them below.`);
    await load();
  }

  const visible = (rows ?? []).filter(
    (r) => !r.name.startsWith('Personal code ') && r.name !== 'Welcome code',
  );
  if (!form)
    return (
      <div class="grid max-w-3xl gap-6">
        <PageHeader
          title="Offers and codes"
          eyebrow="Marketing"
          sub="Discounts shown on the site and codes you share yourself."
        >
          <button
            class="adm-btn adm-btn-primary"
            onClick={() => {
              setForm({ ...EMPTY_OFFER });
              setEditingId(null);
              setErrors([]);
              setMsg(null);
            }}
          >
            New offer
          </button>
        </PageHeader>
        {msg && <Note>{msg}</Note>}
        {!rows && <Loading />}
        {rows && visible.length === 0 && (
          <EmptyState title="No offers yet" hint="Choose New offer to create the first one." />
        )}
        {visible.length > 0 && (
          <ul class="adm-list adm-enter-2">
            {visible.map((r) => (
              <li key={r.id}>
                <button
                  class="adm-row"
                  onClick={() => {
                    setForm(formFromOffer(r));
                    setEditingId(r.id);
                    setErrors([]);
                    setMsg(null);
                  }}
                >
                  <span class="min-w-0">
                    <span class="adm-row-title">{r.name}</span>
                    <span class="adm-row-meta">
                      {r.code ? (
                        <code style={{ fontFamily: 'ui-monospace, monospace' }}>{r.code}</code>
                      ) : (
                        'automatic'
                      )}{' '}
                      · {r.kind === 'percent' ? `${r.value}%` : r.kind.replace('_', ' ')}
                    </span>
                  </span>
                  <Badge tone={r.active ? 'good' : 'quiet'}>{r.active ? 'On' : 'Off'}</Badge>
                </button>
              </li>
            ))}
          </ul>
        )}
        <section class="adm-card adm-pad adm-enter-3 grid gap-4">
          <div>
            <h2 class="adm-h2">Single-use codes</h2>
            <p class="adm-muted adm-small" style={{ margin: '0.35rem 0 0' }}>
              For an apology, loyalty or an influencer. Leave the email empty for a batch, or enter a
              customer's email for one personal code.
            </p>
          </div>
          <div class="grid gap-3 sm:grid-cols-5">
            {(['count', 'prefix', 'percent', 'days', 'email'] as const).map((k) => (
              <label key={k} class="adm-field">
                {
                  {
                    count: 'How many',
                    prefix: 'Prefix',
                    percent: '% off',
                    days: 'Valid (days)',
                    email: 'Customer email',
                  }[k]
                }
                <input
                  class={FIELD}
                  value={batch[k]}
                  onInput={(e) => setBatch({ ...batch, [k]: (e.currentTarget as HTMLInputElement).value })}
                />
              </label>
            ))}
          </div>
          <div>
            <button class="adm-btn adm-btn-secondary" onClick={() => void makeCodes()}>
              Create codes
            </button>
          </div>
          {codes.length > 0 && (
            <textarea
              class={FIELD}
              style={{ fontFamily: 'ui-monospace, monospace', fontSize: '0.875rem' }}
              rows={Math.min(codes.length, 8)}
              readOnly
              value={codes.join('\n')}
              aria-label="New codes"
              onFocus={(e) => (e.currentTarget as HTMLTextAreaElement).select()}
            />
          )}
        </section>
      </div>
    );

  const scopeList =
    form.scope === 'artworks'
      ? opts.artworks
      : form.scope === 'series'
        ? opts.series
        : form.scope === 'collection'
          ? opts.collections
          : [];
  return (
    <form
      class="grid max-w-3xl gap-6"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <div class="grid gap-3">
        <button
          type="button"
          class="adm-back"
          onClick={() => {
            setForm(null);
            setErrors([]);
          }}
        >
          ← All offers
        </button>
        <PageHeader title={editingId ? 'Edit offer' : 'New offer'} eyebrow="Marketing" />
      </div>
      <div class="adm-card adm-pad grid gap-4">
        <label class="adm-field">
          Name (shown to customers)
          <input
            class={FIELD}
            value={form.name}
            onInput={(e) => set('name', (e.currentTarget as HTMLInputElement).value)}
          />
        </label>
        <label class="adm-field">
          Code (leave empty for an automatic offer)
          <input
            class={FIELD}
            value={form.code}
            onInput={(e) => set('code', (e.currentTarget as HTMLInputElement).value)}
          />
        </label>
        <div class="grid gap-3 sm:grid-cols-3">
          <label class="adm-field">
            Gives
            <select
              class={FIELD}
              value={form.kind}
              onChange={(e) => set('kind', (e.currentTarget as HTMLSelectElement).value)}
            >
              {OFFER_KINDS.map((k) => (
                <option key={k} value={k}>
                  {
                    {
                      percent: 'Percent off',
                      flat: 'Flat amount off',
                      free_shipping: 'Free shipping',
                      buy_n: 'Buy N, get % off',
                    }[k]
                  }
                </option>
              ))}
            </select>
          </label>
          {form.kind !== 'free_shipping' && (
            <label class="adm-field">
              {form.kind === 'flat' ? 'Amount (₹)' : 'Percent'}
              <input
                class={FIELD}
                inputMode="decimal"
                value={form.value}
                onInput={(e) => set('value', (e.currentTarget as HTMLInputElement).value)}
              />
            </label>
          )}
          {form.kind === 'buy_n' && (
            <label class="adm-field">
              Buy N
              <input
                class={FIELD}
                inputMode="numeric"
                value={form.buyN}
                onInput={(e) => set('buyN', (e.currentTarget as HTMLInputElement).value)}
              />
            </label>
          )}
        </div>
        <div class="grid gap-3 sm:grid-cols-2">
          <label class="adm-field">
            Maximum discount (₹, optional)
            <input
              class={FIELD}
              inputMode="decimal"
              value={form.maxDiscount}
              onInput={(e) => set('maxDiscount', (e.currentTarget as HTMLInputElement).value)}
            />
          </label>
          <label class="adm-field">
            Minimum order (₹, optional)
            <input
              class={FIELD}
              inputMode="decimal"
              value={form.minOrder}
              onInput={(e) => set('minOrder', (e.currentTarget as HTMLInputElement).value)}
            />
          </label>
        </div>
        <label class="adm-field">
          Applies to
          <select
            class={FIELD}
            value={form.scope}
            onChange={(e) => {
              set('scope', (e.currentTarget as HTMLSelectElement).value);
              set('scopeIds', []);
            }}
          >
            {OFFER_SCOPES.map((s) => (
              <option key={s} value={s}>
                {
                  {
                    all: 'Everything',
                    prints: 'Prints only',
                    originals: 'Originals only',
                    artworks: 'Chosen artworks',
                    series: 'A series',
                    collection: 'A collection',
                  }[s]
                }
              </option>
            ))}
          </select>
        </label>
        {scopeList.length > 0 && (
          <fieldset class="adm-subcard max-h-56 overflow-auto">
            <legend class="adm-h3">Choose</legend>
            {scopeList.map((o) => (
              <label key={o.id} class="adm-check" style={{ minHeight: '2.25rem' }}>
                <input
                  type="checkbox"
                  checked={form.scopeIds.includes(o.id)}
                  onChange={(e) =>
                    set(
                      'scopeIds',
                      (e.currentTarget as HTMLInputElement).checked
                        ? [...form.scopeIds, o.id]
                        : form.scopeIds.filter((x) => x !== o.id),
                    )
                  }
                />
                {o.label}
              </label>
            ))}
          </fieldset>
        )}
        <div class="grid gap-3 sm:grid-cols-2">
          <label class="adm-field">
            Starts
            <input
              class={FIELD}
              type="date"
              value={form.startsAt}
              onInput={(e) => set('startsAt', (e.currentTarget as HTMLInputElement).value)}
            />
          </label>
          <label class="adm-field">
            Ends
            <input
              class={FIELD}
              type="date"
              value={form.endsAt}
              onInput={(e) => set('endsAt', (e.currentTarget as HTMLInputElement).value)}
            />
          </label>
          <label class="adm-field">
            Total uses (empty = unlimited)
            <input
              class={FIELD}
              inputMode="numeric"
              value={form.maxUses}
              onInput={(e) => set('maxUses', (e.currentTarget as HTMLInputElement).value)}
            />
          </label>
          <label class="adm-field">
            Uses per customer
            <input
              class={FIELD}
              inputMode="numeric"
              value={form.perCustomerLimit}
              onInput={(e) => set('perCustomerLimit', (e.currentTarget as HTMLInputElement).value)}
            />
          </label>
        </div>
        <div class="flex flex-wrap gap-5">
          {(
            [
              ['includeOriginals', 'Include originals'],
              ['firstOrderOnly', 'First order only'],
              ['membersOnly', 'Signed-in customers only'],
              ['showBadge', 'Show an Offer badge (automatic offers)'],
              ['active', 'Active'],
            ] as const
          ).map(([k, label]) => (
            <label key={k} class="adm-check">
              <input
                type="checkbox"
                checked={form[k]}
                onChange={(e) => set(k, (e.currentTarget as HTMLInputElement).checked)}
              />
              {label}
            </label>
          ))}
        </div>
      </div>
      {errors.length > 0 && (
        <ul class="adm-note adm-note-bad grid gap-1" role="alert">
          {errors.map((e) => (
            <li key={e}>{e}</li>
          ))}
        </ul>
      )}
      <div class="adm-savebar">
        <button class="adm-btn adm-btn-primary" type="submit">
          Save offer
        </button>
        <button
          type="button"
          class="adm-btn adm-btn-secondary"
          onClick={() => {
            setForm(null);
            setErrors([]);
          }}
        >
          Cancel
        </button>
      </div>
    </form>
  );
}
