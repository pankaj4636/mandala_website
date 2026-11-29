import { useEffect, useState } from 'preact/hooks';
import { fixtureSettings } from '@/data/fixtures';
import { formFromSettings, planSettings, type SettingsForm } from '@/lib/admin-settings';
import type { SiteSettings } from '@/lib/types';
import type { TabProps } from './types';
import { Loading, Note, PageHeader } from './ui';

const FIELD = 'adm-input';
const KEYS = ['contact', 'shipping', 'loader', 'homepage', 'announcement'] as const;

export default function SettingsTab({ db }: TabProps) {
  const [form, setForm] = useState<SettingsForm | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const [msg, setMsg] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);

  useEffect(() => {
    void db
      .from('settings')
      .select('key,value')
      .in('key', [...KEYS])
      .then(({ data, error }) => {
        // never show defaults as if they were the saved values: saving them would overwrite the real settings
        if (error) return setLoadFailed(true);
        const merged: Record<string, unknown> = { ...fixtureSettings };
        for (const r of data ?? [])
          merged[r.key as string] = {
            ...(fixtureSettings[r.key as keyof SiteSettings] as object),
            ...(r.value as object),
          };
        setForm(formFromSettings(merged as unknown as SiteSettings));
      });
  }, []);

  if (loadFailed) return <Note bad>Could not load the settings. Reload the page before making changes.</Note>;
  if (!form) return <Loading />;
  const set = <K extends keyof SettingsForm>(k: K, v: SettingsForm[K]) => setForm({ ...form, [k]: v });
  const text = (k: keyof SettingsForm, label: string, extra = '') => (
    <label class="adm-field">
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
    setMsg(null);
    const plan = planSettings(form);
    if (!plan.ok) return setErrors(plan.errors);
    setErrors([]);
    setSaving(true);
    const rows = Object.entries(plan.values).map(([key, value]) => ({ key, value, is_public: true }));
    const { error } = await db.from('settings').upsert(rows, { onConflict: 'key' });
    setSaving(false);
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
      class="grid max-w-3xl gap-6"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <PageHeader
        title="Settings"
        eyebrow="Studio"
        sub="What visitors see on the site: contact details, shipping and the announcement bar."
      />
      <fieldset class="adm-fieldset">
        <legend>Contact</legend>
        {text('whatsapp', 'WhatsApp number (with country code)')}
        {text('email', 'Business email')}
        {text('replyHours', 'We reply within (hours)', 'num')}
      </fieldset>
      <fieldset class="adm-fieldset sm:grid-cols-3">
        <legend>Shipping</legend>
        {text('rateS', 'Small rate (₹)', 'num')}
        {text('rateM', 'Medium rate (₹)', 'num')}
        {text('rateL', 'Large rate (₹)', 'num')}
        {text('freeThreshold', 'Free shipping from (₹, empty for none)', 'num')}
        {text('dispatchDays', 'Dispatch within (days)', 'num')}
      </fieldset>
      <fieldset class="adm-fieldset">
        <legend>Homepage</legend>
        <label class="adm-field">
          Loader captions (one per line)
          <textarea
            class={FIELD}
            rows={4}
            value={form.captions}
            onInput={(e) => set('captions', (e.currentTarget as HTMLTextAreaElement).value)}
          />
        </label>
        <label class="adm-field">
          Homepage featured artworks (web addresses, one per line, in order)
          <textarea
            class={FIELD}
            rows={4}
            value={form.featuredSlugs}
            onInput={(e) => set('featuredSlugs', (e.currentTarget as HTMLTextAreaElement).value)}
          />
        </label>
      </fieldset>
      <fieldset class="adm-fieldset">
        <legend>Announcement bar</legend>
        <label class="adm-check">
          <input
            type="checkbox"
            checked={form.annEnabled}
            onChange={(e) => set('annEnabled', (e.currentTarget as HTMLInputElement).checked)}
          />
          Show the announcement
        </label>
        {text('annText', 'Text')}
        {text('annLink', 'Link (optional, starts with / or https://)')}
        <div class="grid gap-3 sm:grid-cols-2">
          <label class="adm-field">
            Starts
            <input
              class={FIELD}
              type="date"
              value={form.annStarts}
              onInput={(e) => set('annStarts', (e.currentTarget as HTMLInputElement).value)}
            />
          </label>
          <label class="adm-field">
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
        <ul class="adm-note adm-note-bad grid gap-1" role="alert">
          {errors.map((e) => (
            <li key={e}>{e}</li>
          ))}
        </ul>
      )}
      {msg && <Note>{msg}</Note>}
      <div>
        <button class="adm-btn adm-btn-primary" type="submit" disabled={saving}>
          {saving ? 'Saving…' : 'Save settings'}
        </button>
      </div>
    </form>
  );
}
