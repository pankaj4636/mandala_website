import type { SupabaseClient } from '@supabase/supabase-js';
import { useEffect, useState } from 'preact/hooks';
import { balancePaise, describeCommission, type CommissionHistoryRow } from '@/lib/account-commissions';
import { formatINR } from '@/lib/money';
import { clearPrefill, savePrefill } from '@/lib/prefill';
import { loadWishlist, mergeWishlists, saveWishlist, toInsert } from '@/lib/wishlist';
import { INDIAN_STATES, cleanCheckout, normalisePhone, validateCheckout } from '@/lib/checkout-form';

const FIELD = 'mt-1 w-full rounded-image border border-hairline bg-canvas px-3 py-3 text-base';
const ERR = 'mt-1 block text-sm text-[#a33a2a]';

interface AddressRow {
  id: string;
  label: string | null;
  name: string;
  phone: string;
  line1: string;
  line2: string | null;
  city: string;
  state: string;
  pincode: string;
  is_default: boolean;
}

const BLANK = { label: '', name: '', phone: '', line1: '', line2: '', city: '', state: '', pincode: '' };

export function AddressBook({ db }: { db: SupabaseClient }) {
  const [rows, setRows] = useState<AddressRow[] | null>(null);
  const [form, setForm] = useState(BLANK);
  const [open, setOpen] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState<string | null>(null);

  const load = async () => {
    const { data } = await db
      .from('addresses')
      .select('*')
      .order('is_default', { ascending: false })
      .order('created_at');
    const list = (data ?? []) as AddressRow[];
    setRows(list);
    // the default address prefills checkout on this device (FR-AC-04)
    const d = list.find((a) => a.is_default);
    const { data: sess } = await db.auth.getSession();
    savePrefill(
      d
        ? {
            name: d.name,
            phone: d.phone,
            line1: d.line1,
            line2: d.line2 ?? '',
            city: d.city,
            state: d.state,
            pincode: d.pincode,
            email: sess.session?.user.email ?? '',
          }
        : { email: sess.session?.user.email ?? '' },
    );
  };
  useEffect(() => void load(), [db]);

  async function save(e: Event) {
    e.preventDefault();
    const clean = cleanCheckout({ ...form, email: 'x@x.in' });
    const found = validateCheckout(clean);
    const relevant = Object.fromEntries(
      Object.entries(found).filter(([k]) =>
        ['name', 'phone', 'line1', 'city', 'state', 'pincode'].includes(k),
      ),
    );
    setErrors(relevant as Record<string, string>);
    if (Object.keys(relevant).length) return;
    const cust = await db.rpc('ensure_customer');
    if (cust.error) return setMsg('Please sign in again.');
    const { error } = await db.from('addresses').insert({
      customer_id: cust.data,
      label: form.label.trim() || null,
      name: clean.name,
      phone: clean.phone,
      line1: clean.line1,
      line2: clean.line2 || null,
      city: clean.city,
      state: clean.state,
      pincode: clean.pincode,
      is_default: (rows?.length ?? 0) === 0,
    });
    if (error)
      return setMsg(
        error.message.includes('at most 5')
          ? 'You can save up to 5 addresses. Remove one first.'
          : 'Could not save the address.',
      );
    setForm(BLANK);
    setOpen(false);
    setMsg(null);
    await load();
  }

  async function makeDefault(id: string) {
    await db.from('addresses').update({ is_default: false }).neq('id', id);
    await db.from('addresses').update({ is_default: true }).eq('id', id);
    await load();
  }
  async function remove(id: string) {
    await db.from('addresses').delete().eq('id', id);
    await load();
  }
  const set = (k: keyof typeof BLANK) => (e: Event) =>
    setForm((f) => ({ ...f, [k]: (e.target as HTMLInputElement).value }));
  const input = (k: keyof typeof BLANK, label: string, extra: Record<string, string> = {}) => (
    <label class="block text-sm" for={`ad-${k}`}>
      {label}
      <input id={`ad-${k}`} class={FIELD} value={form[k]} onInput={set(k)} {...extra} />
      {errors[k] && <span class={ERR}>{errors[k]}</span>}
    </label>
  );

  return (
    <div>
      <h2 class="text-2xl">Saved addresses</h2>
      {rows === null && <p class="mt-4 text-muted">Loading…</p>}
      {rows?.length === 0 && !open && <p class="mt-4 text-muted">No saved addresses yet.</p>}
      <ul class="mt-4 grid gap-3">
        {rows?.map((a) => (
          <li key={a.id} class="rounded-image border border-hairline bg-surface p-4 text-sm">
            <p class="font-medium">
              {a.label ?? 'Address'}
              {a.is_default && (
                <span class="ml-2 rounded-pill bg-gold-text px-2 py-0.5 text-xs text-ivory">Default</span>
              )}
            </p>
            <p class="mt-1">
              {a.name} · {a.phone}
            </p>
            <p class="text-muted">
              {[a.line1, a.line2, a.city, a.state, a.pincode].filter(Boolean).join(', ')}
            </p>
            <div class="mt-3 flex gap-5">
              {!a.is_default && (
                <button
                  type="button"
                  class="min-h-11 underline underline-offset-4"
                  onClick={() => void makeDefault(a.id)}
                >
                  Make default
                </button>
              )}
              <button
                type="button"
                class="min-h-11 underline underline-offset-4"
                onClick={() => void remove(a.id)}
              >
                Remove<span class="sr-only"> address {a.line1}</span>
              </button>
            </div>
          </li>
        ))}
      </ul>
      {!open && (rows?.length ?? 0) < 5 && (
        <button type="button" class="btn btn-ghost mt-4" onClick={() => setOpen(true)}>
          Add an address
        </button>
      )}
      {open && (
        <form onSubmit={save} noValidate class="mt-6 grid gap-4">
          {input('label', 'Label (for example Home)')}
          {input('name', 'Full name', { autocomplete: 'name' })}
          {input('phone', 'Phone', { type: 'tel', autocomplete: 'tel' })}
          {input('line1', 'Address line 1')}
          {input('line2', 'Address line 2 (optional)')}
          <div class="grid gap-4 sm:grid-cols-3">
            {input('city', 'City')}
            <label class="block text-sm" for="ad-state">
              State
              <select id="ad-state" class={FIELD} value={form.state} onChange={set('state')}>
                <option value="">Choose…</option>
                {INDIAN_STATES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
              {errors['state'] && <span class={ERR}>{errors['state']}</span>}
            </label>
            {input('pincode', 'PIN code', { inputmode: 'numeric', maxlength: '6' })}
          </div>
          <div class="flex gap-3">
            <button type="submit" class="btn btn-primary">
              Save address
            </button>
            <button
              type="button"
              class="btn btn-ghost"
              onClick={() => {
                setOpen(false);
                setErrors({});
              }}
            >
              Cancel
            </button>
          </div>
        </form>
      )}
      <p role="status" class="mt-3 text-sm text-[#a33a2a]">
        {msg}
      </p>
    </div>
  );
}

interface Prefs {
  new_artworks: boolean;
  offers: boolean;
  newsletter: boolean;
}

export function ProfileTab({ db }: { db: SupabaseClient }) {
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [prefs, setPrefs] = useState<Prefs>({ new_artworks: false, offers: false, newsletter: false });
  const [note, setNote] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    void (async () => {
      const c = await db.from('customers').select('name,phone').maybeSingle();
      setName(c.data?.name ?? '');
      setPhone(c.data?.phone ?? '');
      const p = await db.from('email_subscribers').select('new_artworks,offers,newsletter').maybeSingle();
      if (p.data) setPrefs(p.data as Prefs);
    })();
  }, [db]);

  async function saveProfile(e: Event) {
    e.preventDefault();
    const ph = phone.trim() ? normalisePhone(phone) : null;
    if (ph && !/^\+?[0-9]{10,15}$/.test(ph)) return setNote('Enter a phone number with 10 to 15 digits.');
    const { error } = await db
      .from('customers')
      .update({ name: name.trim() || null, phone: ph })
      .not('id', 'is', null);
    setNote(error ? 'Could not save your details.' : 'Saved.');
  }

  async function togglePref(k: keyof Prefs) {
    const next = { ...prefs, [k]: !prefs[k] };
    setPrefs(next);
    const { error } = await db.rpc('set_email_preferences', {
      p_new_artworks: next.new_artworks,
      p_offers: next.offers,
      p_newsletter: next.newsletter,
    });
    setNote(error ? 'Could not save your email choices.' : 'Email choices saved.');
    if (error) setPrefs(prefs);
  }

  async function deleteAccount() {
    const { error } = await db.rpc('request_account_deletion');
    if (error) return setNote('Could not process the request. Please try again.');
    clearPrefill();
    await db.auth.signOut();
    window.location.href = '/';
  }

  const toggle = (k: keyof Prefs, label: string) => (
    <label class="flex min-h-11 items-center gap-3">
      <input type="checkbox" class="size-5" checked={prefs[k]} onChange={() => void togglePref(k)} /> {label}
    </label>
  );

  return (
    <div class="grid gap-10">
      <form onSubmit={saveProfile} class="grid max-w-md gap-4" noValidate>
        <h2 class="text-2xl">Your details</h2>
        <label class="block text-sm" for="p-name">
          Name
          <input
            id="p-name"
            class={FIELD}
            value={name}
            onInput={(e) => setName((e.target as HTMLInputElement).value)}
            autocomplete="name"
          />
        </label>
        <label class="block text-sm" for="p-phone">
          Phone
          <input
            id="p-phone"
            type="tel"
            class={FIELD}
            value={phone}
            onInput={(e) => setPhone((e.target as HTMLInputElement).value)}
            autocomplete="tel"
          />
        </label>
        <button type="submit" class="btn btn-primary w-fit">
          Save
        </button>
      </form>

      <fieldset class="max-w-md">
        <legend class="text-2xl">Emails from the artist</legend>
        <p class="mt-2 text-sm text-muted">
          Order emails are always sent. These are optional, and you can change them any time.
        </p>
        <div class="mt-3 grid">
          {toggle('new_artworks', 'New artworks')}
          {toggle('offers', 'Offers and discount codes')}
          {toggle('newsletter', 'Newsletter')}
        </div>
      </fieldset>

      <div class="max-w-md">
        <h2 class="text-2xl">Delete my account</h2>
        <p class="mt-2 text-sm text-muted">
          Removes your profile, addresses, wishlist and sign-in within a day. Past orders are kept for
          accounting and tax records and are no longer linked to you.
        </p>
        {confirmDelete ? (
          <div class="mt-4 flex gap-3">
            <button type="button" class="btn btn-primary" onClick={() => void deleteAccount()}>
              Yes, delete everything
            </button>
            <button type="button" class="btn btn-ghost" onClick={() => setConfirmDelete(false)}>
              Keep my account
            </button>
          </div>
        ) : (
          <button type="button" class="btn btn-ghost mt-4" onClick={() => setConfirmDelete(true)}>
            Delete my account
          </button>
        )}
      </div>
      <p role="status" aria-live="polite" class="text-sm">
        {note}
      </p>
    </div>
  );
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface WishRow {
  artwork_id: string;
  artwork: { slug: string; title: string; status: string } | null;
}

/** Saved hearts. On first view, hearts the visitor made as a guest are merged into the account (FR-AC-05). */
export function WishlistTab({ db }: { db: SupabaseClient }) {
  const [rows, setRows] = useState<WishRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    const { data, error: err } = await db
      .from('wishlist_items')
      .select('artwork_id,artwork:artworks(slug,title,status)')
      .order('created_at', { ascending: false });
    if (err) return setError('We could not load your wishlist.');
    const list = (data ?? []) as unknown as WishRow[];
    setRows(list);
    saveWishlist(
      mergeWishlists(
        list.map((r) => r.artwork_id),
        [],
      ),
    );
  };

  useEffect(() => {
    void (async () => {
      const cust = await db.rpc('ensure_customer');
      if (cust.error) return setError('Please sign in again.');
      const saved = await db.from('wishlist_items').select('artwork_id');
      const savedIds = ((saved.data ?? []) as { artwork_id: string }[]).map((r) => r.artwork_id);
      const fresh = toInsert(savedIds, loadWishlist()).filter((id) => UUID.test(id));
      if (fresh.length > 0) {
        await db.from('wishlist_items').upsert(
          fresh.map((artwork_id) => ({ customer_id: cust.data, artwork_id })),
          { onConflict: 'customer_id,artwork_id', ignoreDuplicates: true },
        );
      }
      await load();
    })();
  }, [db]);

  async function remove(id: string) {
    await db.from('wishlist_items').delete().eq('artwork_id', id);
    await load();
  }

  return (
    <div>
      <h2 class="text-2xl">Your wishlist</h2>
      {error && (
        <p role="alert" class="mt-4 text-[#a33a2a]">
          {error}
        </p>
      )}
      {rows === null && !error && <p class="mt-4 text-muted">Loading…</p>}
      {rows?.length === 0 && (
        <p class="mt-4 text-muted">
          Nothing saved yet. Tap the heart on a piece you love.{' '}
          <a class="underline underline-offset-4" href="/collection">
            Browse the collection
          </a>
          .
        </p>
      )}
      <ul class="mt-4 grid gap-3">
        {rows?.map((r) => (
          <li
            key={r.artwork_id}
            class="flex items-center justify-between gap-4 rounded-image border border-hairline bg-surface p-4"
          >
            <div>
              {r.artwork ? (
                <a class="text-lg hover:text-accent" href={`/collection/${r.artwork.slug}`}>
                  {r.artwork.title}
                </a>
              ) : (
                <span class="text-muted">No longer available</span>
              )}
              {r.artwork?.status === 'sold' && (
                <p class="text-sm text-muted">Sold. Prints may still be available.</p>
              )}
            </div>
            <button
              type="button"
              class="min-h-11 text-sm underline underline-offset-4"
              onClick={() => void remove(r.artwork_id)}
            >
              Remove<span class="sr-only"> {r.artwork?.title}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function CommissionsHistory({ db }: { db: SupabaseClient }) {
  const [rows, setRows] = useState<CommissionHistoryRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    void (async () => {
      const cust = await db.rpc('ensure_customer'); // also links earlier requests made with this email
      if (cust.error) return setError('Please sign in again.');
      const { data, error: err } = await db
        .from('commissions')
        .select('id,ref,status,occasion,size,quote_paise,advance_paise,created_at')
        .order('created_at', { ascending: false });
      if (err) return setError('We could not load your commissions.');
      setRows((data ?? []) as CommissionHistoryRow[]);
    })();
  }, []);
  if (error)
    return (
      <p role="alert" class="text-[#a33a2a]">
        {error}
      </p>
    );
  if (!rows) return <p>Loading…</p>;
  if (rows.length === 0)
    return (
      <p>
        You have not asked for a commission yet.{' '}
        <a class="underline" href="/commission">
          Start one
        </a>
        .
      </p>
    );
  return (
    <ul class="grid gap-4">
      {rows.map((r) => {
        const step = describeCommission(r.status);
        const balance = balancePaise(r);
        return (
          <li key={r.id} class="rounded-image border border-hairline p-4">
            <p class="flex flex-wrap justify-between gap-2">
              <strong>{r.ref}</strong>
              <span>{step.label}</span>
            </p>
            <p class="text-sm text-muted">
              {new Date(r.created_at).toLocaleDateString('en-IN', { dateStyle: 'medium' })}
              {r.occasion ? ` · ${r.occasion}` : ''}
              {r.size ? ` · ${r.size}` : ''}
            </p>
            <p class="mt-2 text-sm">{step.next}</p>
            {r.quote_paise ? (
              <p class="mt-2 text-sm tabular-nums">
                Quote {formatINR(r.quote_paise)}
                {balance !== null && balance !== r.quote_paise ? ` · still to pay ${formatINR(balance)}` : ''}
              </p>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}
