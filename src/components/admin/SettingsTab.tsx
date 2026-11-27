import { useEffect, useState } from 'preact/hooks';
import { fixtureSettings } from '@/data/fixtures';
import { formFromSettings, planSettings, type SettingsForm } from '@/lib/admin-settings';
import type { SiteSettings } from '@/lib/types';
import type { TabProps } from './types';

const FIELD = 'mt-1 w-full rounded-image border border-hairline bg-canvas px-3 py-2 text-base';
const KEYS = ['contact', 'shipping', 'loader', 'homepage', 'announcement'] as const;

export default function SettingsTab({ db }: TabProps) {
  const [form, setForm] = useState<SettingsForm | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const [msg, setMsg] = useState<string | null>(null);

  useEffect(() => {
    void db
      .from('settings')
      .select('key,value')
      .in('key', [...KEYS])
      .then(({ data }) => {
        const merged: Record<string, unknown> = { ...fixtureSettings };
        for (const r of data ?? [])
          merged[r.key as string] = {
            ...(fixtureSettings[r.key as keyof SiteSettings] as object),
            ...(r.value as object),
          };
        setForm(formFromSettings(merged as unknown as SiteSettings));
      });
  }, []);

  if (!form) return <p>Loading…</p>;
  const set = <K extends keyof SettingsForm>(k: K, v: SettingsForm[K]) => setForm({ ...form, [k]: v });
  const text = (k: keyof SettingsForm, label: string, extra = '') => (
    <label class="text-sm">
      {label}
      <input
        class={FIELD}
        value={form[k] as string}
        inputMode={extra === 'num' ? 'decimal' : undefined}
        onInput={(e) => set(k, (e.currentTarget as HTMLInputElement).value as never)}
      />
    </label>
  );

  async function save() {
    if (!form) return;
    const plan = planSettings(form);
    if (!plan.ok) return setErrors(plan.errors);
    setErrors([]);
    const rows = Object.entries(plan.values).map(([key, value]) => ({ key, value, is_public: true }));
    const { error } = await db.from('settings').upsert(rows, { onConflict: 'key' });
    if (error) return setErrors(['Could not save the settings.']);
    const session = (await db.auth.getSession()).data.session;
    void fetch('/api/admin/rebuild', {
      method: 'POST',
      headers: { Authorization: `Bearer ${session?.access_token ?? ''}` },
    });
    setMsg('Saved. The site updates within a few minutes.');
  }

  return (
    <form
      class="grid max-w-2xl gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <h1 class="text-2xl">Settings</h1>
      <fieldset class="grid gap-3">
        <legend class="text-lg">Contact</legend>
        {text('whatsapp', 'WhatsApp number (with country code)')}
        {text('email', 'Business email')}
        {text('replyHours', 'We reply within (hours)', 'num')}
      </fieldset>
      <fieldset class="grid gap-3 sm:grid-cols-3">
        <legend class="text-lg">Shipping</legend>
        {text('rateS', 'Small rate (₹)', 'num')}
        {text('rateM', 'Medium rate (₹)', 'num')}
        {text('rateL', 'Large rate (₹)', 'num')}
        {text('freeThreshold', 'Free shipping from (₹, empty for none)', 'num')}
        {text('dispatchDays', 'Dispatch within (days)', 'num')}
      </fieldset>
      <label class="text-sm">
        Loader captions (one per line)
        <textarea
          class={FIELD}
          rows={4}
          value={form.captions}
          onInput={(e) => set('captions', (e.currentTarget as HTMLTextAreaElement).value)}
        />
      </label>
      <label class="text-sm">
        Homepage featured artworks (web addresses, one per line, in order)
        <textarea
          class={FIELD}
          rows={4}
          value={form.featuredSlugs}
          onInput={(e) => set('featuredSlugs', (e.currentTarget as HTMLTextAreaElement).value)}
        />
      </label>
      <fieldset class="grid gap-3">
        <legend class="text-lg">Announcement bar</legend>
        <label class="flex min-h-11 items-center gap-2 text-sm">
          <input
            type="checkbox"
            class="size-5"
            checked={form.annEnabled}
            onChange={(e) => set('annEnabled', (e.currentTarget as HTMLInputElement).checked)}
          />{' '}
          Show the announcement
        </label>
        {text('annText', 'Text')}
        {text('annLink', 'Link (optional, starts with / or https://)')}
        <div class="grid gap-3 sm:grid-cols-2">
          <label class="text-sm">
            Starts
            <input
              class={FIELD}
              type="date"
              value={form.annStarts}
              onInput={(e) => set('annStarts', (e.currentTarget as HTMLInputElement).value)}
            />
          </label>
          <label class="text-sm">
            Ends
            <input
              class={FIELD}
              type="date"
              value={form.annEnds}
              onInput={(e) => set('annEnds', (e.currentTarget as HTMLInputElement).value)}
            />
          </label>
        </div>
      </fieldset>
      {errors.length > 0 && (
        <ul class="text-sm text-red-700" role="alert">
          {errors.map((e) => (
            <li key={e}>{e}</li>
          ))}
        </ul>
      )}
      {msg && (
        <p class="text-sm" role="status">
          {msg}
        </p>
      )}
      <button class="btn btn-primary justify-self-start" type="submit">
        Save settings
      </button>
    </form>
  );
}
