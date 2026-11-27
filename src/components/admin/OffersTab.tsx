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

interface ListRow extends OfferRow {
  id: string;
}
interface Opt {
  id: string;
  label: string;
}

const FIELD = 'mt-1 w-full rounded-image border border-hairline bg-canvas px-3 py-2 text-base';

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
    const list = generateCodes(customerId ? 1 : Number(batch.count), batch.prefix);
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
    await load();
  }

  if (!form)
    return (
      <div class="grid max-w-3xl gap-4">
        <div class="flex items-center gap-3">
          <h1 class="text-2xl">Offers and codes</h1>
          <button
            class="btn btn-primary"
            onClick={() => {
              setForm({ ...EMPTY_OFFER });
              setEditingId(null);
              setErrors([]);
              setMsg(null);
            }}
          >
            New offer
          </button>
        </div>
        {msg && (
          <p class="text-sm" role="status">
            {msg}
          </p>
        )}
        <ul class="divide-y divide-hairline border-y border-hairline">
          {(rows ?? [])
            .filter((r) => !r.name.startsWith('Personal code ') && r.name !== 'Welcome code')
            .map((r) => (
              <li key={r.id}>
                <button
                  class="flex min-h-12 w-full items-center justify-between gap-3 px-2 py-2 text-left"
                  onClick={() => {
                    setForm(formFromOffer(r));
                    setEditingId(r.id);
                    setErrors([]);
                    setMsg(null);
                  }}
                >
                  <span>
                    <strong>{r.name}</strong>
                    <br />
                    <span class="text-sm text-muted">
                      {r.code ?? 'automatic'} ·{' '}
                      {r.kind === 'percent' ? `${r.value}%` : r.kind.replace('_', ' ')}
                    </span>
                  </span>
                  <span class="text-sm">{r.active ? 'On' : 'Off'}</span>
                </button>
              </li>
            ))}
        </ul>
        <section class="rounded-image border border-hairline bg-surface p-4">
          <h2 class="text-xl">Single-use codes</h2>
          <p class="mt-1 text-sm text-muted">
            For an apology, loyalty or an influencer. Leave the email empty for a batch, or enter a customer's
            email for one personal code.
          </p>
          <div class="mt-3 grid gap-3 sm:grid-cols-5">
            {(['count', 'prefix', 'percent', 'days', 'email'] as const).map((k) => (
              <label key={k} class="text-sm">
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
          <button class="btn btn-ghost mt-3" onClick={() => void makeCodes()}>
            Create codes
          </button>
          {codes.length > 0 && (
            <textarea
              class={FIELD}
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
      class="grid max-w-2xl gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <div class="flex items-center gap-3">
        <button type="button" class="underline" onClick={() => setForm(null)}>
          ← Back
        </button>
        <h1 class="text-2xl">{editingId ? 'Edit offer' : 'New offer'}</h1>
      </div>
      <label class="text-sm">
        Name (shown to customers)
        <input
          class={FIELD}
          value={form.name}
          onInput={(e) => set('name', (e.currentTarget as HTMLInputElement).value)}
        />
      </label>
      <label class="text-sm">
        Code (leave empty for an automatic offer)
        <input
          class={FIELD}
          value={form.code}
          onInput={(e) => set('code', (e.currentTarget as HTMLInputElement).value)}
        />
      </label>
      <div class="grid gap-3 sm:grid-cols-3">
        <label class="text-sm">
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
          <label class="text-sm">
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
          <label class="text-sm">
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
        <label class="text-sm">
          Maximum discount (₹, optional)
          <input
            class={FIELD}
            inputMode="decimal"
            value={form.maxDiscount}
            onInput={(e) => set('maxDiscount', (e.currentTarget as HTMLInputElement).value)}
          />
        </label>
        <label class="text-sm">
          Minimum order (₹, optional)
          <input
            class={FIELD}
            inputMode="decimal"
            value={form.minOrder}
            onInput={(e) => set('minOrder', (e.currentTarget as HTMLInputElement).value)}
          />
        </label>
      </div>
      <label class="text-sm">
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
        <fieldset class="grid max-h-56 gap-1 overflow-auto rounded-image border border-hairline p-2">
          <legend class="text-sm">Choose</legend>
          {scopeList.map((o) => (
            <label key={o.id} class="flex min-h-9 items-center gap-2 text-sm">
              <input
                type="checkbox"
                class="size-5"
                checked={form.scopeIds.includes(o.id)}
                onChange={(e) =>
                  set(
                    'scopeIds',
                    (e.currentTarget as HTMLInputElement).checked
                      ? [...form.scopeIds, o.id]
                      : form.scopeIds.filter((x) => x !== o.id),
                  )
                }
              />{' '}
              {o.label}
            </label>
          ))}
        </fieldset>
      )}
      <div class="grid gap-3 sm:grid-cols-2">
        <label class="text-sm">
          Starts
          <input
            class={FIELD}
            type="date"
            value={form.startsAt}
            onInput={(e) => set('startsAt', (e.currentTarget as HTMLInputElement).value)}
          />
        </label>
        <label class="text-sm">
          Ends
          <input
            class={FIELD}
            type="date"
            value={form.endsAt}
            onInput={(e) => set('endsAt', (e.currentTarget as HTMLInputElement).value)}
          />
        </label>
        <label class="text-sm">
          Total uses (empty = unlimited)
          <input
            class={FIELD}
            inputMode="numeric"
            value={form.maxUses}
            onInput={(e) => set('maxUses', (e.currentTarget as HTMLInputElement).value)}
          />
        </label>
        <label class="text-sm">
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
          <label key={k} class="flex min-h-11 items-center gap-2 text-sm">
            <input
              type="checkbox"
              class="size-5"
              checked={form[k]}
              onChange={(e) => set(k, (e.currentTarget as HTMLInputElement).checked)}
            />{' '}
            {label}
          </label>
        ))}
      </div>
      {errors.length > 0 && (
        <ul class="text-sm text-red-700" role="alert">
          {errors.map((e) => (
            <li key={e}>{e}</li>
          ))}
        </ul>
      )}
      <button class="btn btn-primary justify-self-start" type="submit">
        Save offer
      </button>
    </form>
  );
}
