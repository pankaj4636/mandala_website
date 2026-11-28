/** Admin shell: sign-in by emailed code (existing admins only), role check, tab navigation. Each tab is its own lazy chunk. */
import type { SupabaseClient, User } from '@supabase/supabase-js';
import { lazy, Suspense } from 'preact/compat';
import { useEffect, useState } from 'preact/hooks';
import { cleanOtp, isEmail, isOtp } from '@/lib/account';
import { isAdminUser } from '@/lib/admin-auth';
import { SITE } from '@/lib/site';
import { getBrowserClient } from '@/lib/supabase-browser';
import type { TabProps } from './types';

const TABS = {
  dashboard: { label: 'Dashboard', View: lazy(() => import('./DashboardTab')) },
  artworks: { label: 'Artworks', View: lazy(() => import('./ArtworksTab')) },
  orders: { label: 'Orders', View: lazy(() => import('./OrdersTab')) },
  commissions: { label: 'Commissions', View: lazy(() => import('./CommissionsTab')) },
  customers: { label: 'Customers', View: lazy(() => import('./CustomersTab')) },
  offers: { label: 'Offers', View: lazy(() => import('./OffersTab')) },
  campaigns: { label: 'Emails', View: lazy(() => import('./CampaignsTab')) },
  reviews: { label: 'Reviews', View: lazy(() => import('./ReviewsTab')) },
  settings: { label: 'Settings', View: lazy(() => import('./SettingsTab')) },
} satisfies Record<string, { label: string; View: (p: TabProps) => preact.JSX.Element }>;
type TabKey = keyof typeof TABS;

/** 24px outline icons, one path each (decorative: the text label carries the meaning). */
const ICON: Record<TabKey, string> = {
  dashboard: 'M4 13h6V4H4v9Zm10 7h6V4h-6v16ZM4 20h6v-3H4v3Z',
  artworks: 'M4 5h16v14H4V5Zm0 11 4-4 3 3 4-5 5 6',
  orders: 'M6 7h12l1 13H5L6 7Zm3 0a3 3 0 0 1 6 0',
  commissions: 'M4 5h16v11H9l-5 4V5Z',
  customers: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-8 8a8 8 0 0 1 16 0',
  offers: 'M4 12 12 4h8v8l-8 8-8-8Zm12-4h.01',
  campaigns: 'M3 6h18v12H3V6Zm0 1 9 7 9-7',
  reviews: 'm12 4 2.4 5 5.6.8-4 3.9.9 5.5L12 16.5 7.1 19.2l.9-5.5-4-3.9 5.6-.8L12 4Z',
  settings:
    'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Zm7-3-2-.6-.5-1.2 1-1.8-1.4-1.4-1.8 1-1.2-.5L12 4h-2l-.6 2-1.2.5-1.8-1L5 7l1 1.8-.5 1.2L4 12v2l2 .6.5 1.2-1 1.8L7 19l1.8-1 1.2.5.6 2h2l.6-2 1.2-.5 1.8 1 1.4-1.4-1-1.8.5-1.2 2-.6v-2Z',
};

function Icon({ name }: { name: TabKey }) {
  return (
    <svg
      class="h-5 w-5 shrink-0"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width="1.6"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
    >
      <path d={ICON[name]} />
    </svg>
  );
}

const tabFromHash = (): TabKey => {
  const h = typeof location === 'undefined' ? '' : location.hash.slice(1);
  return h in TABS ? (h as TabKey) : 'dashboard';
};

const FIELD = 'mt-1 w-full rounded-image border border-hairline bg-canvas px-3 py-3 text-base';

interface Props {
  supabaseUrl: string;
  anonKey: string;
  cloudName: string;
}

function SignIn({ db }: { db: SupabaseClient }) {
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [step, setStep] = useState<'email' | 'code'>('email');
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function send(e: Event) {
    e.preventDefault();
    if (!isEmail(email)) return setMsg('Enter a valid email address.');
    setBusy(true);
    // shouldCreateUser is false: only people already added as admins can get a code here
    const { error } = await db.auth.signInWithOtp({
      email: email.trim().toLowerCase(),
      options: { shouldCreateUser: false },
    });
    setBusy(false);
    if (error) return setMsg('We could not send a code to that address.');
    setMsg(null);
    setStep('code');
  }
  async function verify(e: Event) {
    e.preventDefault();
    if (!isOtp(code)) return setMsg('Enter the 6-digit code from your email.');
    setBusy(true);
    const { error } = await db.auth.verifyOtp({
      email: email.trim().toLowerCase(),
      token: cleanOtp(code),
      type: 'email',
    });
    setBusy(false);
    if (error) setMsg('That code is wrong or has expired.');
  }
  return (
    <main class="grid min-h-screen place-items-center p-4">
      <div class="w-full max-w-sm rounded-image border border-hairline bg-surface p-8 shadow-sm">
        <p class="eyebrow">{SITE.name}</p>
        <h1 class="mt-1 text-3xl">Admin sign-in</h1>
        <p class="mt-2 text-sm text-muted">
          {step === 'email'
            ? 'We will email you a 6-digit code. Only approved admins can sign in.'
            : `Enter the code we sent to ${email.trim().toLowerCase()}.`}
        </p>
        <form class="mt-6 grid gap-4" onSubmit={step === 'email' ? send : verify} noValidate>
          {step === 'email' ? (
            <label class="text-sm">
              Email
              <input
                class={FIELD}
                type="email"
                autocomplete="email"
                value={email}
                onInput={(e) => setEmail((e.target as HTMLInputElement).value)}
              />
            </label>
          ) : (
            <label class="text-sm">
              6-digit code
              <input
                class={FIELD}
                inputMode="numeric"
                autocomplete="one-time-code"
                value={code}
                onInput={(e) => setCode((e.target as HTMLInputElement).value)}
              />
            </label>
          )}
          <button class="btn btn-primary" type="submit" disabled={busy}>
            {step === 'email' ? 'Email me a code' : 'Sign in'}
          </button>
          {msg && (
            <p class="text-sm text-red-700" role="alert">
              {msg}
            </p>
          )}
          {step === 'code' && (
            <button type="button" class="text-sm underline" onClick={() => setStep('email')}>
              Use a different email
            </button>
          )}
        </form>
      </div>
    </main>
  );
}

function Loading() {
  return (
    <p class="grid min-h-[40vh] place-items-center text-muted" role="status">
      Loading…
    </p>
  );
}

export default function AdminApp({ supabaseUrl, anonKey, cloudName }: Props) {
  const [db, setDb] = useState<SupabaseClient | null>(null);
  const [user, setUser] = useState<User | null | undefined>(undefined);
  const [tab, setTabState] = useState<TabKey>(tabFromHash);
  const setTab = (k: TabKey) => {
    setTabState(k);
    history.replaceState(null, '', `#${k}`); // a reload or a shared link lands on the same section
  };

  useEffect(() => {
    if (!supabaseUrl || !anonKey) return setUser(null);
    let unsub: (() => void) | undefined;
    void getBrowserClient(supabaseUrl, anonKey).then(async (c) => {
      setDb(c);
      setUser((await c.auth.getSession()).data.session?.user ?? null);
      unsub = c.auth.onAuthStateChange((_e, s) => setUser(s?.user ?? null)).data.subscription.unsubscribe;
    });
    return () => unsub?.();
  }, [supabaseUrl, anonKey]);

  if (user === undefined) return <Loading />;
  if (!supabaseUrl || !anonKey)
    return <p class="p-6">Supabase is not configured yet. Add the keys to .env and restart.</p>;
  if (!db) return <Loading />;
  if (!user) return <SignIn db={db} />;
  if (!isAdminUser(user))
    return (
      <main class="mx-auto max-w-sm p-6 pt-24">
        <h1 class="text-3xl">Not authorised</h1>
        <p class="mt-3">This account is not an admin.</p>
        <button class="btn btn-ghost mt-6" onClick={() => void db.auth.signOut()}>
          Sign out
        </button>
      </main>
    );

  const View = TABS[tab].View;
  const keys = Object.keys(TABS) as TabKey[];
  return (
    <div class="min-h-screen lg:grid lg:grid-cols-[15rem_1fr]">
      <aside class="border-b border-hairline bg-surface lg:sticky lg:top-0 lg:flex lg:h-screen lg:flex-col lg:border-r lg:border-b-0">
        <div class="flex items-center justify-between gap-3 px-4 py-3 lg:block lg:px-5 lg:py-6">
          <div>
            <p class="eyebrow">{SITE.name}</p>
            <strong class="font-heading text-xl">Admin</strong>
          </div>
          <div class="flex items-center gap-1 lg:hidden">
            <a class="min-h-11 px-3 py-2 text-sm underline" href="/" target="_blank" rel="noopener">
              View site
            </a>
            <button class="min-h-11 px-3 text-sm underline" onClick={() => void db.auth.signOut()}>
              Sign out
            </button>
          </div>
        </div>
        <nav
          class="flex gap-1 overflow-x-auto px-2 pb-2 lg:flex-1 lg:flex-col lg:overflow-visible lg:px-3 lg:pb-0"
          aria-label="Admin sections"
        >
          {keys.map((k) => (
            <button
              key={k}
              class={`flex min-h-11 shrink-0 items-center gap-3 rounded-image px-3 text-left text-sm transition-colors ${
                tab === k
                  ? 'bg-ivory font-medium text-ink shadow-[inset_3px_0_0_var(--color-gold)]'
                  : 'text-muted hover:bg-ivory hover:text-ink'
              }`}
              aria-current={tab === k ? 'page' : undefined}
              onClick={() => setTab(k)}
            >
              <Icon name={k} />
              {TABS[k].label}
            </button>
          ))}
        </nav>
        <div class="hidden border-t border-hairline p-4 lg:block">
          <p class="truncate text-xs text-muted" title={user.email ?? ''}>
            {user.email}
          </p>
          <div class="mt-2 flex gap-4 text-sm">
            <a class="underline" href="/" target="_blank" rel="noopener">
              View site
            </a>
            <button class="underline" onClick={() => void db.auth.signOut()}>
              Sign out
            </button>
          </div>
        </div>
      </aside>
      <main class="mx-auto w-full max-w-6xl p-4 lg:p-8">
        <Suspense fallback={<Loading />}>
          <View db={db} cloudName={cloudName} />
        </Suspense>
      </main>
    </div>
  );
}
