/** Admin shell: sign-in by emailed code (existing admins only), role check, tab navigation. Each tab is its own lazy chunk. */
import type { SupabaseClient, User } from '@supabase/supabase-js';
import { lazy, Suspense } from 'preact/compat';
import { useEffect, useState } from 'preact/hooks';
import { cleanOtp, isEmail, isOtp } from '@/lib/account';
import { isAdminUser } from '@/lib/admin-auth';
import { SITE } from '@/lib/site';
import { getBrowserClient } from '@/lib/supabase-browser';
import type { TabProps } from './types';
import { Loading as TabLoading } from './ui';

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
      stroke-width="1.7"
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

const FIELD = 'adm-input';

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
      options: { shouldCreateUser: false, emailRedirectTo: `${location.origin}/admin` },
    });
    setBusy(false);
    if (error) return setMsg('We could not send a code to that address.');
    setMsg(null);
    setCode('');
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
    <main class="adm-auth">
      <div class="adm-auth-card adm-enter">
        <div class="adm-brand" style={{ marginBottom: '1.75rem' }}>
          <span class="adm-brand-mark" aria-hidden="true">
            M
          </span>
          <span>
            <span class="adm-brand-name" style={{ color: 'var(--a-ink)' }}>
              {SITE.name}
            </span>
            <span class="adm-brand-sub">Studio admin</span>
          </span>
        </div>
        <h1 class="adm-title" style={{ fontSize: '2rem' }}>
          {step === 'email' ? 'Welcome back' : 'Check your email'}
        </h1>
        <p class="adm-sub">
          {step === 'email'
            ? 'We will email you a 6-digit code. Only approved admins can sign in.'
            : `Enter the code we sent to ${email.trim().toLowerCase()}.`}
        </p>
        <form
          style={{ display: 'grid', gap: '1rem', marginTop: '1.5rem' }}
          onSubmit={step === 'email' ? send : verify}
          noValidate
        >
          {step === 'email' ? (
            <label class="adm-field">
              Email
              <input
                class={FIELD}
                type="email"
                autocomplete="email"
                placeholder="you@example.com"
                value={email}
                onInput={(e) => setEmail((e.target as HTMLInputElement).value)}
              />
            </label>
          ) : (
            <label class="adm-field">
              6-digit code
              <input
                class={FIELD}
                style={{ letterSpacing: '0.35em', fontSize: '1.25rem', textAlign: 'center' }}
                inputMode="numeric"
                autocomplete="one-time-code"
                placeholder="······"
                value={code}
                onInput={(e) => setCode((e.target as HTMLInputElement).value)}
              />
            </label>
          )}
          <button class="adm-btn adm-btn-primary" type="submit" disabled={busy}>
            {busy ? 'Please wait…' : step === 'email' ? 'Email me a code' : 'Sign in'}
          </button>
          {msg && (
            <p class="adm-note adm-note-bad" role="alert" style={{ margin: 0 }}>
              {msg}
            </p>
          )}
          {step === 'code' && (
            <button
              type="button"
              class="adm-link"
              style={{ justifySelf: 'center' }}
              onClick={() => {
                setStep('email');
                setMsg(null);
                setCode('');
              }}
            >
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
    <div class="adm-auth" role="status" aria-label="Loading">
      <div class="adm-spinner" />
    </div>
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
    // browser back/forward or an edited address bar should move to that section too
    const onHash = () => setTabState(tabFromHash());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  useEffect(() => {
    if (!supabaseUrl || !anonKey) return setUser(null);
    let cancelled = false;
    let unsub: (() => void) | undefined;
    void getBrowserClient(supabaseUrl, anonKey).then(async (c) => {
      if (cancelled) return;
      setDb(c);
      const session = (await c.auth.getSession()).data.session;
      if (cancelled) return;
      setUser(session?.user ?? null);
      const { data } = c.auth.onAuthStateChange((_e, s) => setUser(s?.user ?? null));
      if (cancelled) data.subscription.unsubscribe();
      else unsub = () => data.subscription.unsubscribe();
    });
    return () => {
      cancelled = true; // an unmount before the client was ready must not leave a listener behind
      unsub?.();
    };
  }, [supabaseUrl, anonKey]);

  if (user === undefined) return <Loading />;
  if (!supabaseUrl || !anonKey)
    return (
      <main class="adm-auth">
        <p class="adm-note adm-note-bad" role="alert">
          Supabase is not configured yet. Add the keys to .env and restart.
        </p>
      </main>
    );
  if (!db) return <Loading />;
  if (!user) return <SignIn db={db} />;
  if (!isAdminUser(user))
    return (
      <main class="adm-auth">
        <div class="adm-auth-card adm-enter">
          <h1 class="adm-title" style={{ fontSize: '2rem' }}>
            Not authorised
          </h1>
          <p class="adm-sub">This account is not an admin.</p>
          <button
            class="adm-btn adm-btn-secondary"
            style={{ marginTop: '1.5rem' }}
            onClick={() => void db.auth.signOut()}
          >
            Sign out
          </button>
        </div>
      </main>
    );

  const View = TABS[tab].View;
  const keys = Object.keys(TABS) as TabKey[];
  return (
    <div class="adm-shell lg:grid lg:grid-cols-[16rem_1fr]">
      <aside class="adm-side lg:sticky lg:top-0 lg:flex lg:h-screen lg:flex-col">
        <div class="flex items-center justify-between gap-3 px-4 py-3 lg:block lg:px-5 lg:pt-7 lg:pb-5">
          <div class="adm-brand">
            <span class="adm-brand-mark" aria-hidden="true">
              M
            </span>
            <span>
              <span class="adm-brand-name">{SITE.name}</span>
              <span class="adm-brand-sub">Studio admin</span>
            </span>
          </div>
          <div class="flex items-center gap-3 lg:hidden">
            <a class="adm-side-link" href="/" target="_blank" rel="noopener">
              View site
            </a>
            <button class="adm-side-link" onClick={() => void db.auth.signOut()}>
              Sign out
            </button>
          </div>
        </div>
        <nav
          class="flex gap-1 overflow-x-auto px-3 pb-3 lg:flex-1 lg:flex-col lg:overflow-x-visible lg:overflow-y-auto lg:pb-0"
          aria-label="Admin sections"
        >
          {keys.map((k) => (
            <button
              key={k}
              type="button"
              class="adm-nav-item"
              aria-current={tab === k ? 'page' : undefined}
              onClick={() => setTab(k)}
            >
              <Icon name={k} />
              {TABS[k].label}
            </button>
          ))}
        </nav>
        <div class="hidden border-t p-4 lg:block" style={{ borderColor: 'rgb(255 255 255 / 0.1)' }}>
          <div class="flex items-center gap-3">
            <span class="adm-avatar" aria-hidden="true">
              {(user.email ?? '?').charAt(0)}
            </span>
            <p
              class="min-w-0 truncate text-xs"
              style={{ color: '#cfc8ba', margin: 0 }}
              title={user.email ?? ''}
            >
              {user.email}
            </p>
          </div>
          <div class="mt-3 flex gap-4">
            <a class="adm-side-link" href="/" target="_blank" rel="noopener">
              View site
            </a>
            <button class="adm-side-link" onClick={() => void db.auth.signOut()}>
              Sign out
            </button>
          </div>
        </div>
      </aside>
      <main class="adm-main mx-auto w-full max-w-6xl p-4 sm:p-6 lg:p-10">
        <Suspense fallback={<TabLoading />}>
          <div key={tab} class="adm-enter">
            <View db={db} cloudName={cloudName} />
          </div>
        </Suspense>
      </main>
    </div>
  );
}
