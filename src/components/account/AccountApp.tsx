import type { Session, SupabaseClient } from '@supabase/supabase-js';
import { useEffect, useState } from 'preact/hooks';
import { STATUS_LABEL, canBuyAgain, cleanOtp, hasInvoice, isEmail, isOtp, maskEmail } from '@/lib/account';
import { addItem, loadCart, saveCart } from '@/lib/cart';
import { clearPrefill, loadPrefill, savePrefill } from '@/lib/prefill';
import { formatINR } from '@/lib/money';
import type { OrderStatus } from '@/lib/order-state';
import { getBrowserClient } from '@/lib/supabase-browser';
import { AddressBook, CommissionsHistory, ProfileTab, WishlistTab } from './AccountExtras';

interface Props {
  supabaseUrl: string;
  anonKey: string;
  googleEnabled: boolean;
}

interface OrderRow {
  id: string;
  number: string;
  status: OrderStatus;
  total_paise: number;
  created_at: string;
  access_token: string;
  courier: string | null;
  tracking_no: string | null;
  order_items: {
    title_snapshot: string;
    qty: number;
    price_paise: number;
    coa_serial: string | null;
    variant_id: string | null;
  }[];
}

const FIELD = 'mt-1 w-full rounded-image border border-hairline bg-canvas px-3 py-3 text-base';

export default function AccountApp({ supabaseUrl, anonKey, googleEnabled }: Props) {
  const [db, setDb] = useState<SupabaseClient | null>(null);
  const [session, setSession] = useState<Session | null | undefined>(undefined);

  useEffect(() => {
    let off: (() => void) | undefined;
    void getBrowserClient(supabaseUrl, anonKey).then(async (c) => {
      setDb(c);
      const { data } = await c.auth.getSession();
      setSession(data.session);
      const sub = c.auth.onAuthStateChange((_e, s) => setSession(s));
      off = () => sub.data.subscription.unsubscribe();
    });
    return () => off?.();
  }, [supabaseUrl, anonKey]);

  if (!db || session === undefined) return <p class="text-muted">Loading…</p>;
  return session ? <SignedIn db={db} session={session} /> : <SignIn db={db} googleEnabled={googleEnabled} />;
}

function SignIn({ db, googleEnabled }: { db: SupabaseClient; googleEnabled: boolean }) {
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [step, setStep] = useState<'email' | 'code'>('email');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  async function sendCode(e: Event) {
    e.preventDefault();
    if (!isEmail(email)) return setMsg('Enter a valid email address.');
    setBusy(true);
    setMsg(null);
    const { error } = await db.auth.signInWithOtp({
      email: email.trim().toLowerCase(),
      options: { shouldCreateUser: true },
    });
    setBusy(false);
    if (error) return setMsg('We could not send a code. Please try again in a minute.');
    setStep('code');
  }

  async function verify(e: Event) {
    e.preventDefault();
    if (!isOtp(code)) return setMsg('Enter the 6-digit code from your email.');
    setBusy(true);
    setMsg(null);
    const { error } = await db.auth.verifyOtp({
      email: email.trim().toLowerCase(),
      token: cleanOtp(code),
      type: 'email',
    });
    setBusy(false);
    if (error) setMsg('That code is wrong or has expired. Check it, or request a new one.');
  }

  return (
    <div class="mx-auto max-w-md">
      <h2 class="text-2xl">Sign in or create an account</h2>
      <p class="mt-2 text-muted">No password needed. We email you a 6-digit code.</p>
      {step === 'email' ? (
        <form onSubmit={sendCode} class="mt-6 grid gap-4" noValidate>
          <label class="block text-sm" for="a-email">
            Email
            <input
              id="a-email"
              type="email"
              autocomplete="email"
              inputmode="email"
              class={FIELD}
              value={email}
              onInput={(e) => setEmail((e.target as HTMLInputElement).value)}
            />
          </label>
          <button type="submit" class="btn btn-primary" disabled={busy}>
            {busy ? 'Sending…' : 'Email me a code'}
          </button>
          {googleEnabled && (
            <button
              type="button"
              class="btn btn-ghost"
              onClick={() =>
                void db.auth.signInWithOAuth({
                  provider: 'google',
                  options: { redirectTo: window.location.href },
                })
              }
            >
              Continue with Google
            </button>
          )}
        </form>
      ) : (
        <form onSubmit={verify} class="mt-6 grid gap-4" noValidate>
          <p>
            We sent a code to <strong>{maskEmail(email)}</strong>.
          </p>
          <label class="block text-sm" for="a-code">
            6-digit code
            <input
              id="a-code"
              inputmode="numeric"
              autocomplete="one-time-code"
              maxLength={9}
              class={FIELD}
              value={code}
              onInput={(e) => setCode((e.target as HTMLInputElement).value)}
            />
          </label>
          <button type="submit" class="btn btn-primary" disabled={busy}>
            {busy ? 'Checking…' : 'Sign in'}
          </button>
          <button
            type="button"
            class="text-sm underline underline-offset-4"
            onClick={() => {
              setStep('email');
              setCode('');
              setMsg(null);
            }}
          >
            Use a different email or send a new code
          </button>
        </form>
      )}
      <p role="status" aria-live="polite" class="mt-4 text-sm text-[#a33a2a]">
        {msg}
      </p>
      <p class="mt-6 text-sm text-muted">
        Prefer not to sign in? You can always{' '}
        <a class="underline underline-offset-4" href="/collection">
          check out as a guest
        </a>
        .
      </p>
    </div>
  );
}

function SignedIn({ db, session }: { db: SupabaseClient; session: Session }) {
  const [orders, setOrders] = useState<OrderRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<'orders' | 'commissions' | 'wishlist' | 'addresses' | 'profile'>('orders');

  useEffect(() => {
    let live = true;
    void (async () => {
      savePrefill({ ...loadPrefill(), email: session.user.email ?? '' });
      // creates the customer row on first sign-in and links earlier guest orders with this email
      const ensured = await db.rpc('ensure_customer');
      if (ensured.error) return live && setError('We could not load your account. Please try again.');
      const { data, error: err } = await db
        .from('orders')
        .select(
          'id,number,status,total_paise,created_at,access_token,courier,tracking_no,order_items(title_snapshot,qty,price_paise,coa_serial,variant_id)',
        )
        .neq('status', 'pending_payment')
        .order('created_at', { ascending: false });
      if (!live) return;
      if (err) setError('We could not load your orders. Please try again.');
      else setOrders(data as unknown as OrderRow[]);
    })();
    return () => {
      live = false;
    };
  }, [db]);

  async function buyAgain(o: OrderRow) {
    const ids = o.order_items
      .filter((i) => i.variant_id && canBuyAgain({ isOriginal: /— Original$/.test(i.title_snapshot) }))
      .map((i) => i.variant_id as string);
    if (ids.length === 0) return;
    const { data } = await db
      .from('variants')
      .select(
        'id,label,price_paise,stock,size_band,is_original,artwork:artworks!inner(id,slug,title,status,series_id)',
      )
      .in('id', ids);
    let cart = loadCart();
    for (const v of (data ?? []) as unknown as {
      id: string;
      label: string;
      price_paise: number;
      stock: number;
      size_band: 'S' | 'M' | 'L';
      is_original: boolean;
      artwork: { id: string; slug: string; title: string; status: string; series_id: string | null };
    }[]) {
      if (v.is_original || v.stock < 1 || v.artwork.status !== 'published') continue;
      cart = addItem(cart, {
        variantId: v.id,
        artworkId: v.artwork.id,
        slug: v.artwork.slug,
        title: v.artwork.title,
        variantLabel: v.label,
        imageUrl: null,
        pricePaise: v.price_paise,
        isOriginal: false,
        sizeBand: v.size_band,
        seriesId: v.artwork.series_id,
        collectionIds: [],
        maxQty: v.stock,
      });
    }
    saveCart(cart);
    window.dispatchEvent(new Event('ma-cart-change'));
    window.location.href = '/cart';
  }

  return (
    <div>
      <div class="flex flex-wrap items-center justify-between gap-3">
        <p class="text-muted">Signed in as {session.user.email}</p>
        <button
          type="button"
          class="btn btn-ghost"
          onClick={() => {
            clearPrefill();
            void db.auth.signOut();
          }}
        >
          Sign out
        </button>
      </div>
      <div role="tablist" aria-label="Account sections" class="mt-6 flex gap-2 border-b border-hairline">
        {(['orders', 'commissions', 'wishlist', 'addresses', 'profile'] as const).map((t) => (
          <button
            key={t}
            type="button"
            role="tab"
            aria-selected={tab === t}
            onClick={() => setTab(t)}
            class={`min-h-11 px-4 text-sm ${tab === t ? 'border-b-2 border-ink font-medium' : 'text-muted'}`}
          >
            {t === 'orders'
              ? 'Orders'
              : t === 'commissions'
                ? 'Commissions'
                : t === 'wishlist'
                  ? 'Wishlist'
                  : t === 'addresses'
                    ? 'Addresses'
                    : 'Profile and privacy'}
          </button>
        ))}
      </div>
      {tab === 'commissions' && (
        <div class="mt-8">
          <CommissionsHistory db={db} />
        </div>
      )}
      {tab === 'wishlist' && (
        <div class="mt-8">
          <WishlistTab db={db} />
        </div>
      )}
      {tab === 'addresses' && (
        <div class="mt-8">
          <AddressBook db={db} />
        </div>
      )}
      {tab === 'profile' && (
        <div class="mt-8">
          <ProfileTab db={db} />
        </div>
      )}
      {tab === 'orders' && (
        <>
          <h2 class="mt-8 text-2xl">Your orders</h2>
          {error && (
            <p role="alert" class="mt-4 text-[#a33a2a]">
              {error}
            </p>
          )}
          {orders === null && !error && <p class="mt-4 text-muted">Loading your orders…</p>}
          {orders?.length === 0 && (
            <p class="mt-4 text-muted">
              No orders yet.{' '}
              <a class="underline underline-offset-4" href="/collection">
                Browse the collection
              </a>
              .
            </p>
          )}
          <ul class="mt-4 grid gap-4">
            {orders?.map((o) => {
              const t = encodeURIComponent(o.access_token);
              return (
                <li key={o.id} class="rounded-image border border-hairline bg-surface p-5">
                  <div class="flex flex-wrap justify-between gap-2">
                    <p class="font-medium">{o.number}</p>
                    <p class="text-muted">
                      {STATUS_LABEL[o.status]} ·{' '}
                      {new Date(o.created_at).toLocaleDateString('en-IN', {
                        day: 'numeric',
                        month: 'short',
                        year: 'numeric',
                      })}
                    </p>
                  </div>
                  <ul class="mt-3 text-sm">
                    {o.order_items.map((i, n) => (
                      <li key={n} class="flex justify-between gap-3 py-1">
                        <span>
                          {i.title_snapshot}
                          {i.qty > 1 ? ` × ${i.qty}` : ''}
                          {i.coa_serial && <span class="text-muted"> · Certificate {i.coa_serial}</span>}
                        </span>
                        <span class="tabular-nums">{formatINR(i.price_paise * i.qty)}</span>
                      </li>
                    ))}
                  </ul>
                  {o.tracking_no && (
                    <p class="mt-2 text-sm">
                      Courier: {o.courier ?? '—'} · Tracking {o.tracking_no}
                    </p>
                  )}
                  <div class="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm">
                    <span class="text-base tabular-nums">{formatINR(o.total_paise)}</span>
                    <a class="underline underline-offset-4" href={`/order/${o.id}?t=${t}`}>
                      View
                    </a>
                    {hasInvoice(o.status) && (
                      <a class="underline underline-offset-4" href={`/api/order/${o.id}/invoice.pdf?t=${t}`}>
                        Invoice
                      </a>
                    )}
                    {o.order_items
                      .filter((i) => i.coa_serial)
                      .map((i) => (
                        <a
                          key={i.coa_serial}
                          class="underline underline-offset-4"
                          href={`/api/order/${o.id}/certificate.pdf?t=${t}&s=${encodeURIComponent(i.coa_serial ?? '')}`}
                        >
                          Certificate
                        </a>
                      ))}
                    {o.order_items.some((i) => i.variant_id && !/— Original$/.test(i.title_snapshot)) && (
                      <button
                        type="button"
                        class="underline underline-offset-4"
                        onClick={() => void buyAgain(o)}
                      >
                        Buy again
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </div>
  );
}
