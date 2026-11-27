/** Admin shell: sign-in by emailed code (existing admins only), role check, tab navigation. Each tab is its own lazy chunk. */
import type { SupabaseClient, User } from '@supabase/supabase-js';
import { lazy, Suspense } from 'preact/compat';
import { useEffect, useState } from 'preact/hooks';
import { cleanOtp, isEmail, isOtp } from '@/lib/account';
import { isAdminUser } from '@/lib/admin-auth';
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
    <main class="mx-auto max-w-sm p-6 pt-24">
      <h1 class="text-3xl">Admin</h1>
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
      </form>
    </main>
  );
}

export default function AdminApp({ supabaseUrl, anonKey, cloudName }: Props) {
  const [db, setDb] = useState<SupabaseClient | null>(null);
  const [user, setUser] = useState<User | null | undefined>(undefined);
  const [tab, setTab] = useState<TabKey>('dashboard');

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

  if (user === undefined) return <p class="p-6">Loading…</p>;
  if (!supabaseUrl || !anonKey) return <p class="p-6">Supabase is not configured yet.</p>;
  if (!db) return <p class="p-6">Loading…</p>;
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
  return (
    <div class="min-h-screen">
      <header class="sticky top-0 z-10 flex flex-wrap items-center gap-4 border-b border-hairline bg-ivory px-4 py-2">
        <strong class="text-lg">Admin</strong>
        <nav class="flex flex-wrap gap-1" aria-label="Admin sections">
          {(Object.keys(TABS) as TabKey[]).map((k) => (
            <button
              key={k}
              class={`min-h-11 px-3 ${tab === k ? 'border-b-2 border-gold' : 'text-muted'}`}
              aria-current={tab === k ? 'page' : undefined}
              onClick={() => setTab(k)}
            >
              {TABS[k].label}
            </button>
          ))}
        </nav>
        <button class="ml-auto min-h-11 px-3 text-sm underline" onClick={() => void db.auth.signOut()}>
          Sign out
        </button>
      </header>
      <main class="p-4">
        <Suspense fallback={<p>Loading…</p>}>
          <View db={db} cloudName={cloudName} />
        </Suspense>
      </main>
    </div>
  );
}
