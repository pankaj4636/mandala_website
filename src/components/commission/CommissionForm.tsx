import { lazy, Suspense } from 'preact/compat';
import { useRef, useState } from 'preact/hooks';
import { BUDGET_BANDS, OCCASIONS, SIZES } from '@/lib/commission-service';
import { checkImage, uploadImage } from '@/lib/upload-client';

const SketchPad = lazy(() => import('./SketchPad'));
const FIELD = 'mt-1 w-full rounded-image border border-hairline bg-canvas px-3 py-3 text-base';

interface Props {
  turnstileKey?: string | undefined;
}

export default function CommissionForm({ turnstileKey }: Props) {
  const form = useRef<HTMLFormElement>(null);
  const [files, setFiles] = useState<File[]>([]);
  const [sketch, setSketch] = useState<Blob | null>(null);
  const [showPad, setShowPad] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ field?: string | undefined; message: string } | null>(null);
  const [done, setDone] = useState<{ ref: string; whatsappUrl: string } | null>(null);

  const pick = (list: FileList | null) => {
    const next = [...files, ...Array.from(list ?? [])];
    if (next.length > 3)
      return setError({ field: 'files', message: 'You can add up to 3 reference images.' });
    for (const f of next) {
      const problem = checkImage(f);
      if (problem) return setError({ field: 'files', message: `${f.name}: ${problem}` });
    }
    setError(null);
    setFiles(next);
  };

  const submit = async (e: Event) => {
    e.preventDefault();
    const f = form.current;
    if (!f || !f.reportValidity()) return;
    setBusy(true);
    setError(null);
    try {
      const referenceUrls = await Promise.all(files.map((x) => uploadImage(x)));
      const sketchUrl = sketch ? await uploadImage(sketch) : undefined;
      const d = new FormData(f);
      const res = await fetch('/api/commission', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...Object.fromEntries(
            [
              'name',
              'phone',
              'email',
              'occasion',
              'size',
              'colours',
              'meaning',
              'budgetBand',
              'deadline',
              'website',
            ].map((k) => [k, d.get(k)]),
          ),
          // "Order in my colours" links here with ?from=<artwork slug> (FR-CL-12)
          referenceArtworkSlug: new URLSearchParams(location.search).get('from') ?? undefined,
          referenceUrls,
          sketchUrl,
          turnstileToken: d.get('cf-turnstile-response'),
        }),
      });
      const body = (await res.json()) as {
        ref?: string;
        whatsappUrl?: string;
        error?: string;
        field?: string;
      };
      if (!res.ok || !body.ref || !body.whatsappUrl)
        return setError({
          field: body.field,
          message: body.error ?? 'Something went wrong. Please try again.',
        });
      setDone({ ref: body.ref, whatsappUrl: body.whatsappUrl });
    } catch (err) {
      setError({ message: err instanceof Error ? err.message : 'Network problem. Please try again.' });
    } finally {
      setBusy(false);
    }
  };

  if (done)
    return (
      <div class="rounded-image border border-hairline bg-surface p-6" role="status">
        <h2 class="text-2xl">Request received</h2>
        <p class="mt-2 text-lg">
          Your reference is <strong>{done.ref}</strong>. We will reply within a day with ideas and a quote.
        </p>
        <p class="mt-4">
          <a class="btn btn-primary" href={done.whatsappUrl} rel="noopener">
            Continue on WhatsApp
          </a>
        </p>
      </div>
    );

  const err = (k: string) =>
    error?.field === k ? (
      <p class="mt-1 text-sm text-red-700" role="alert">
        {error.message}
      </p>
    ) : null;

  return (
    <form ref={form} onSubmit={submit} class="grid gap-4" noValidate>
      <label class="text-sm">
        Your name
        <input class={FIELD} name="name" autocomplete="name" required maxLength={100} />
        {err('name')}
      </label>
      <div class="grid gap-4 sm:grid-cols-2">
        <label class="text-sm">
          Phone (WhatsApp)
          <input
            class={FIELD}
            name="phone"
            type="tel"
            autocomplete="tel"
            inputMode="tel"
            required
            maxLength={20}
          />
          {err('phone')}
        </label>
        <label class="text-sm">
          Email
          <input
            class={FIELD}
            name="email"
            type="email"
            autocomplete="email"
            inputMode="email"
            required
            maxLength={254}
          />
          {err('email')}
        </label>
      </div>
      <div class="grid gap-4 sm:grid-cols-2">
        <label class="text-sm">
          What is it for?
          <select class={FIELD} name="occasion">
            <option value="">Choose</option>
            {OCCASIONS.map((o) => (
              <option key={o}>{o}</option>
            ))}
          </select>
        </label>
        <label class="text-sm">
          Size
          <select class={FIELD} name="size">
            <option value="">Choose</option>
            {SIZES.map((o) => (
              <option key={o}>{o}</option>
            ))}
          </select>
        </label>
      </div>
      <label class="text-sm">
        Colours you love
        <input
          class={FIELD}
          name="colours"
          maxLength={200}
          placeholder="e.g. teal, gold and a little saffron"
        />
      </label>
      <label class="text-sm">
        Meaning, names or symbols to include
        <textarea
          class={FIELD}
          name="meaning"
          rows={4}
          maxLength={1500}
          placeholder="A name, a date, a story, anything that matters"
        />
      </label>
      <div class="grid gap-4 sm:grid-cols-2">
        <label class="text-sm">
          Budget
          <select class={FIELD} name="budgetBand">
            <option value="">Choose</option>
            {BUDGET_BANDS.map((o) => (
              <option key={o}>{o}</option>
            ))}
          </select>
        </label>
        <label class="text-sm">
          Needed by (optional)
          <input class={FIELD} name="deadline" type="date" />
          {err('deadline')}
        </label>
      </div>

      <fieldset class="grid gap-2">
        <legend class="text-sm">Reference images (optional, up to 3, 5 MB each)</legend>
        <input
          type="file"
          aria-label="Choose reference images"
          accept="image/jpeg,image/png,image/webp"
          multiple
          onChange={(e) => {
            pick((e.currentTarget as HTMLInputElement).files);
            (e.currentTarget as HTMLInputElement).value = '';
          }}
          class="text-sm"
        />
        {files.length > 0 && (
          <ul class="text-sm">
            {files.map((f, i) => (
              <li key={f.name + i} class="flex items-center gap-3">
                {f.name}
                <button
                  type="button"
                  class="underline"
                  onClick={() => setFiles(files.filter((_, j) => j !== i))}
                >
                  Remove
                </button>
              </li>
            ))}
          </ul>
        )}
        {err('files')}
        {err('referenceUrls')}
      </fieldset>

      <div class="grid gap-2">
        <button
          type="button"
          class="btn btn-ghost justify-self-start"
          aria-expanded={showPad}
          onClick={() => setShowPad(!showPad)}
        >
          {showPad ? 'Hide the sketch pad' : 'Draw a quick idea (optional)'}
        </button>
        {showPad && (
          <Suspense fallback={<p class="text-sm">Loading…</p>}>
            <SketchPad onUse={setSketch} />
          </Suspense>
        )}
        {sketch && !showPad && <p class="text-sm">Your sketch is attached.</p>}
        {err('sketchUrl')}
      </div>

      <input
        type="text"
        name="website"
        tabIndex={-1}
        autocomplete="off"
        aria-hidden="true"
        class="absolute -left-[9999px] h-0 w-0 opacity-0"
      />
      {turnstileKey && <div class="cf-turnstile" data-sitekey={turnstileKey} />}
      <button type="submit" class="btn btn-primary justify-self-start" disabled={busy}>
        {busy ? 'Sending…' : 'Send request'}
      </button>
      {error && !error.field && (
        <p class="text-sm text-red-700" role="alert">
          {error.message}
        </p>
      )}
    </form>
  );
}
