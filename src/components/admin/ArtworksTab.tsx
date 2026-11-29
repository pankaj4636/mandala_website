import { useEffect, useState } from 'preact/hooks';
import {
  ARTWORK_STATUSES,
  EMPTY_ARTWORK,
  IMAGE_KINDS,
  SIZE_BANDS,
  htmlToStory,
  moveItem,
  planArtwork,
  slugify,
  type ArtworkForm,
} from '@/lib/admin-artworks';
import { paiseToRupees } from '@/lib/admin-commissions';
import { imageUrl } from '@/lib/cloudinary';
import { EmptyState, Loading, Note, PageHeader, StatusBadge } from './ui';
import { checkImage, uploadImageFull } from '@/lib/upload-client';
import type { TabProps } from './types';

interface ListRow {
  id: string;
  title: string;
  slug: string;
  status: string;
  artwork_images: { cloudinary_public_id: string; kind: string }[];
}
interface Series {
  id: string;
  name: string;
}

const FIELD = 'adm-input';

export default function ArtworksTab({ db, cloudName }: TabProps) {
  const [list, setList] = useState<ListRow[] | null>(null);
  const [series, setSeries] = useState<Series[]>([]);
  const [form, setForm] = useState<ArtworkForm | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [campaign, setCampaign] = useState<{ id: string; scheduled_for: string } | null>(null);

  const load = async () => {
    const [a, s] = await Promise.all([
      db
        .from('artworks')
        .select('id,title,slug,status,artwork_images(cloudinary_public_id,kind)')
        .order('created_at', { ascending: false })
        .limit(200),
      db.from('series').select('id,name').order('name'),
    ]);
    setList((a.data ?? []) as unknown as ListRow[]);
    setSeries((s.data ?? []) as Series[]);
  };
  useEffect(() => void load(), []);

  const set = <K extends keyof ArtworkForm>(k: K, v: ArtworkForm[K]) =>
    setForm((f) => (f ? { ...f, [k]: v } : f));

  async function edit(id: string) {
    setMsg(null);
    setErrors([]);
    const { data } = await db
      .from('artworks')
      .select('*, variants(*), artwork_images(*)')
      .eq('id', id)
      .single();
    if (!data) return setMsg('Could not load that artwork.');
    const d = data as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
    setEditingId(id);
    setForm({
      title: d.title,
      slug: d.slug,
      type: d.type,
      status: d.status,
      year: d.year?.toString() ?? '',
      medium: d.medium ?? '',
      surface: d.surface ?? '',
      widthCm: d.width_cm?.toString() ?? '',
      heightCm: d.height_cm?.toString() ?? '',
      framed: d.framed,
      hoursTaken: d.hours_taken?.toString() ?? '',
      penSize: d.pen_size ?? '',
      story: htmlToStory(d.story),
      makingNotes: d.making_notes ?? '',
      seriesId: d.series_id ?? '',
      featured: d.featured,
      seoTitle: d.seo_title ?? '',
      seoDescription: d.seo_description ?? '',
      variants: [...d.variants]
        .sort((a, b) => a.sort_order - b.sort_order)
        .map((v) => ({
          id: v.id,
          label: v.label,
          price: paiseToRupees(v.price_paise),
          stock: String(v.stock),
          sizeBand: v.size_band,
          isOriginal: v.is_original,
        })),
      images: [...d.artwork_images]
        .sort((a, b) => a.sort_order - b.sort_order)
        .map((i) => ({
          id: i.id,
          publicId: i.cloudinary_public_id,
          alt: i.alt,
          kind: i.kind,
          width: i.width,
          height: i.height,
        })),
    });
    const c = await db
      .from('email_campaigns')
      .select('id,scheduled_for')
      .eq('status', 'scheduled')
      .contains('artwork_ids', [id])
      .maybeSingle();
    setCampaign((c.data as { id: string; scheduled_for: string } | null) ?? null);
  }

  async function addImages(files: FileList | null) {
    if (!form || !files) return;
    const session = (await db.auth.getSession()).data.session;
    const headers = { Authorization: `Bearer ${session?.access_token ?? ''}` };
    setBusy(true);
    try {
      let images = form.images;
      for (const f of Array.from(files)) {
        const problem = checkImage(f);
        if (problem) {
          setMsg(`${f.name}: ${problem}`);
          continue;
        }
        const r = await uploadImageFull(f, '/api/admin/upload-signature', headers);
        images = [
          ...images,
          {
            publicId: r.publicId,
            alt: '',
            kind: images.some((i) => i.kind === 'main') ? 'detail' : 'main',
            width: r.width,
            height: r.height,
          },
        ];
      }
      set('images', images);
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'Upload failed.');
    } finally {
      setBusy(false);
    }
  }

  async function save() {
    if (!form) return;
    const plan = planArtwork(form);
    if (!plan.ok) return setErrors(plan.errors);
    setErrors([]);
    setBusy(true);
    try {
      const { rows } = plan;
      let id = editingId;
      if (id) {
        const { error } = await db.from('artworks').update(rows.artwork).eq('id', id);
        if (error)
          throw new Error(
            error.message.includes('duplicate')
              ? 'That web address is already used by another artwork.'
              : error.message,
          );
      } else {
        const { data, error } = await db.from('artworks').insert(rows.artwork).select('id').single();
        if (error)
          throw new Error(
            error.message.includes('duplicate')
              ? 'That web address is already used by another artwork.'
              : error.message,
          );
        id = (data as { id: string }).id;
      }
      // variants and images: remove the ones taken out, then upsert the rest in order
      for (const [table, kept] of [
        ['variants', rows.variants],
        ['artwork_images', rows.images],
      ] as const) {
        const keep = kept.map((r) => r.id).filter(Boolean) as string[];
        const existing = await db.from(table).select('id').eq('artwork_id', id);
        const drop = ((existing.data ?? []) as { id: string }[])
          .map((r) => r.id)
          .filter((x) => !keep.includes(x));
        if (drop.length) await db.from(table).delete().in('id', drop);
        for (const r of kept) {
          const { error } = r.id
            ? await db.from(table).update(r).eq('id', r.id)
            : await db.from(table).insert({ ...r, artwork_id: id });
          if (error) throw new Error(error.message);
        }
      }
      const session = (await db.auth.getSession()).data.session;
      void fetch('/api/admin/rebuild', {
        method: 'POST',
        headers: { Authorization: `Bearer ${session?.access_token ?? ''}` },
      });
      setMsg(
        rows.artwork['status'] === 'published' ? 'Saved. The site updates within a few minutes.' : 'Saved.',
      );
      await load();
      await edit(id as string);
    } catch (e) {
      setErrors([e instanceof Error ? e.message : 'Could not save.']);
    } finally {
      setBusy(false);
    }
  }

  async function cancelEmail() {
    if (!campaign) return;
    const { error } = await db
      .from('email_campaigns')
      .update({ status: 'cancelled' })
      .eq('id', campaign.id)
      .eq('status', 'scheduled');
    if (error) return setMsg('Could not cancel the email. Try again.');
    setCampaign(null);
    setMsg('The new-artwork email was cancelled.');
  }

  if (!form)
    return (
      <div class="grid gap-6">
        <PageHeader
          title="Artworks"
          eyebrow="Catalogue"
          sub={list ? `${list.length} ${list.length === 1 ? 'artwork' : 'artworks'}` : undefined}
        >
          <button
            class="adm-btn adm-btn-primary"
            onClick={() => {
              setForm({ ...EMPTY_ARTWORK });
              setEditingId(null);
              setCampaign(null);
              setErrors([]);
              setMsg(null);
            }}
          >
            New artwork
          </button>
        </PageHeader>
        {msg && <Note>{msg}</Note>}
        {!list && <Loading />}
        {list && list.length === 0 && (
          <EmptyState title="No artworks yet" hint="Choose New artwork to add the first one." />
        )}
        <ul class="adm-enter-2 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {(list ?? []).map((a) => {
            const main = a.artwork_images.find((i) => i.kind === 'main') ?? a.artwork_images[0];
            return (
              <li key={a.id}>
                <button
                  class="adm-card adm-card-hover flex w-full items-center gap-4 p-3 text-left"
                  style={{ cursor: 'pointer', font: 'inherit', color: 'inherit' }}
                  onClick={() => void edit(a.id)}
                >
                  {main && (cloudName || main.cloudinary_public_id.startsWith('/')) ? (
                    <img
                      src={imageUrl(cloudName, main.cloudinary_public_id, {
                        width: 160,
                        height: 160,
                        crop: 'fill',
                      })}
                      alt=""
                      width={64}
                      height={64}
                      class="adm-thumb"
                    />
                  ) : (
                    <span class="adm-thumb" />
                  )}
                  <span class="grid min-w-0 gap-1">
                    <strong class="truncate">{a.title}</strong>
                    <span>
                      <StatusBadge status={a.status} />
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    );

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
            setMsg(null);
          }}
        >
          ← All artworks
        </button>
        <PageHeader title={editingId ? 'Edit artwork' : 'New artwork'} eyebrow="Catalogue" />
      </div>
      <fieldset class="adm-fieldset">
        <legend>Details</legend>
        <label class="adm-field">
          Title
          <input
            class={FIELD}
            value={form.title}
            maxLength={120}
            onInput={(e) => {
              const v = (e.currentTarget as HTMLInputElement).value;
              setForm({ ...form, title: v, slug: editingId ? form.slug : slugify(v) });
            }}
          />
        </label>
        <div class="grid gap-3 sm:grid-cols-3">
          <label class="adm-field">
            Web address
            <input
              class={FIELD}
              value={form.slug}
              onInput={(e) => set('slug', (e.currentTarget as HTMLInputElement).value)}
            />
          </label>
          <label class="adm-field">
            Status
            <select
              class={FIELD}
              value={form.status}
              onChange={(e) =>
                set('status', (e.currentTarget as HTMLSelectElement).value as ArtworkForm['status'])
              }
            >
              {ARTWORK_STATUSES.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </label>
          <label class="adm-field">
            Type
            <select
              class={FIELD}
              value={form.type}
              onChange={(e) =>
                set('type', (e.currentTarget as HTMLSelectElement).value as ArtworkForm['type'])
              }
            >
              <option value="original">Original (with prints)</option>
              <option value="print_only">Prints only</option>
            </select>
          </label>
        </div>
        <div class="grid gap-3 sm:grid-cols-4">
          <label class="adm-field">
            Year
            <input
              class={FIELD}
              inputMode="numeric"
              value={form.year}
              onInput={(e) => set('year', (e.currentTarget as HTMLInputElement).value)}
            />
          </label>
          <label class="adm-field">
            Width (cm)
            <input
              class={FIELD}
              inputMode="decimal"
              value={form.widthCm}
              onInput={(e) => set('widthCm', (e.currentTarget as HTMLInputElement).value)}
            />
          </label>
          <label class="adm-field">
            Height (cm)
            <input
              class={FIELD}
              inputMode="decimal"
              value={form.heightCm}
              onInput={(e) => set('heightCm', (e.currentTarget as HTMLInputElement).value)}
            />
          </label>
          <label class="adm-field">
            Hours taken
            <input
              class={FIELD}
              inputMode="decimal"
              value={form.hoursTaken}
              onInput={(e) => set('hoursTaken', (e.currentTarget as HTMLInputElement).value)}
            />
          </label>
        </div>
        <div class="grid gap-3 sm:grid-cols-3">
          <label class="adm-field">
            Medium
            <input
              class={FIELD}
              value={form.medium}
              placeholder="Micron pen on paper"
              onInput={(e) => set('medium', (e.currentTarget as HTMLInputElement).value)}
            />
          </label>
          <label class="adm-field">
            Paper or canvas
            <input
              class={FIELD}
              value={form.surface}
              onInput={(e) => set('surface', (e.currentTarget as HTMLInputElement).value)}
            />
          </label>
          <label class="adm-field">
            Pen size
            <input
              class={FIELD}
              value={form.penSize}
              placeholder="0.05 mm"
              onInput={(e) => set('penSize', (e.currentTarget as HTMLInputElement).value)}
            />
          </label>
        </div>
        <div class="flex flex-wrap items-center gap-6">
          <label class="adm-check">
            <input
              type="checkbox"
              checked={form.framed}
              onChange={(e) => set('framed', (e.currentTarget as HTMLInputElement).checked)}
            />
            Framed
          </label>
          <label class="adm-check">
            <input
              type="checkbox"
              checked={form.featured}
              onChange={(e) => set('featured', (e.currentTarget as HTMLInputElement).checked)}
            />
            Featured on the homepage
          </label>
          <label class="adm-field">
            Series
            <select
              class={`${FIELD} adm-input-auto`}
              value={form.seriesId}
              onChange={(e) => set('seriesId', (e.currentTarget as HTMLSelectElement).value)}
            >
              <option value="">None</option>
              {series.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>
        </div>
        <label class="adm-field">
          Story of this mandala (blank line between paragraphs)
          <textarea
            class={FIELD}
            rows={6}
            value={form.story}
            onInput={(e) => set('story', (e.currentTarget as HTMLTextAreaElement).value)}
          />
        </label>
        <label class="adm-field">
          Making notes
          <textarea
            class={FIELD}
            rows={3}
            value={form.makingNotes}
            onInput={(e) => set('makingNotes', (e.currentTarget as HTMLTextAreaElement).value)}
          />
        </label>
      </fieldset>

      <fieldset class="adm-fieldset">
        <legend>Options (original and prints)</legend>
        {form.variants.map((v, i) => (
          <div key={v.id ?? i} class="adm-subcard items-end sm:grid-cols-[2fr_1fr_1fr_1fr_auto_auto]">
            <label class="adm-field">
              Name
              <input
                class={FIELD}
                value={v.label}
                onInput={(e) =>
                  set(
                    'variants',
                    form.variants.map((x, j) =>
                      j === i ? { ...x, label: (e.currentTarget as HTMLInputElement).value } : x,
                    ),
                  )
                }
              />
            </label>
            <label class="adm-field">
              Price (₹)
              <input
                class={FIELD}
                inputMode="decimal"
                value={v.price}
                onInput={(e) =>
                  set(
                    'variants',
                    form.variants.map((x, j) =>
                      j === i ? { ...x, price: (e.currentTarget as HTMLInputElement).value } : x,
                    ),
                  )
                }
              />
            </label>
            <label class="adm-field">
              Stock
              <input
                class={FIELD}
                inputMode="numeric"
                value={v.stock}
                onInput={(e) =>
                  set(
                    'variants',
                    form.variants.map((x, j) =>
                      j === i ? { ...x, stock: (e.currentTarget as HTMLInputElement).value } : x,
                    ),
                  )
                }
              />
            </label>
            <label class="adm-field">
              Ships as
              <select
                class={FIELD}
                value={v.sizeBand}
                onChange={(e) =>
                  set(
                    'variants',
                    form.variants.map((x, j) =>
                      j === i ? { ...x, sizeBand: (e.currentTarget as HTMLSelectElement).value } : x,
                    ),
                  )
                }
              >
                {SIZE_BANDS.map((b) => (
                  <option key={b}>{b}</option>
                ))}
              </select>
            </label>
            <label class="adm-check">
              <input
                type="checkbox"
                checked={v.isOriginal}
                onChange={(e) =>
                  set(
                    'variants',
                    form.variants.map((x, j) =>
                      j === i ? { ...x, isOriginal: (e.currentTarget as HTMLInputElement).checked } : x,
                    ),
                  )
                }
              />
              Original
            </label>
            <button
              type="button"
              class="adm-link adm-link-danger"
              onClick={() =>
                set(
                  'variants',
                  form.variants.filter((_, j) => j !== i),
                )
              }
            >
              Remove
            </button>
          </div>
        ))}
        <button
          type="button"
          class="adm-btn adm-btn-secondary justify-self-start"
          onClick={() =>
            set('variants', [
              ...form.variants,
              { label: '', price: '', stock: '10', sizeBand: 'S', isOriginal: false },
            ])
          }
        >
          Add an option
        </button>
      </fieldset>

      <fieldset class="adm-fieldset">
        <legend>Images</legend>
        <input
          type="file"
          accept="image/jpeg,image/png,image/webp"
          multiple
          disabled={busy}
          onChange={(e) => {
            void addImages((e.currentTarget as HTMLInputElement).files);
            (e.currentTarget as HTMLInputElement).value = '';
          }}
          class="adm-file"
        />
        {form.images.map((im, i) => (
          <div key={im.id ?? im.publicId} class="adm-subcard items-end sm:grid-cols-[64px_2fr_1fr_auto]">
            {(cloudName || im.publicId.startsWith('/')) && (
              <img
                src={imageUrl(cloudName, im.publicId, { width: 128, height: 128, crop: 'fill' })}
                alt=""
                width={64}
                height={64}
                class="adm-thumb"
              />
            )}
            <label class="adm-field">
              Describe the image (required)
              <input
                class={FIELD}
                value={im.alt}
                onInput={(e) =>
                  set(
                    'images',
                    form.images.map((x, j) =>
                      j === i ? { ...x, alt: (e.currentTarget as HTMLInputElement).value } : x,
                    ),
                  )
                }
              />
            </label>
            <label class="adm-field">
              Kind
              <select
                class={FIELD}
                value={im.kind}
                onChange={(e) =>
                  set(
                    'images',
                    form.images.map((x, j) =>
                      j === i ? { ...x, kind: (e.currentTarget as HTMLSelectElement).value } : x,
                    ),
                  )
                }
              >
                {IMAGE_KINDS.map((k) => (
                  <option key={k}>{k}</option>
                ))}
              </select>
            </label>
            <span class="flex gap-1">
              <button
                type="button"
                class="adm-icon-btn"
                aria-label="Move up"
                disabled={i === 0}
                onClick={() => set('images', moveItem(form.images, i, i - 1))}
              >
                ↑
              </button>
              <button
                type="button"
                class="adm-icon-btn"
                aria-label="Move down"
                disabled={i === form.images.length - 1}
                onClick={() => set('images', moveItem(form.images, i, i + 1))}
              >
                ↓
              </button>
              <button
                type="button"
                class="adm-link adm-link-danger"
                onClick={() =>
                  set(
                    'images',
                    form.images.filter((_, j) => j !== i),
                  )
                }
              >
                Remove
              </button>
            </span>
          </div>
        ))}
      </fieldset>

      <fieldset class="adm-fieldset">
        <legend>Search engines</legend>
        <label class="adm-field">
          Title (max 70)
          <input
            class={FIELD}
            value={form.seoTitle}
            maxLength={70}
            onInput={(e) => set('seoTitle', (e.currentTarget as HTMLInputElement).value)}
          />
        </label>
        <label class="adm-field">
          Description (max 170)
          <textarea
            class={FIELD}
            rows={2}
            maxLength={170}
            value={form.seoDescription}
            onInput={(e) => set('seoDescription', (e.currentTarget as HTMLTextAreaElement).value)}
          />
        </label>
      </fieldset>

      {campaign && (
        <p class="adm-note m-0">
          <span>
            A new-artwork email to subscribers is scheduled for{' '}
            {new Date(campaign.scheduled_for).toLocaleString('en-IN')}.{' '}
            <button type="button" class="adm-link" onClick={() => void cancelEmail()}>
              Cancel the email
            </button>
          </span>
        </p>
      )}
      {errors.length > 0 && (
        <ul class="adm-note adm-note-bad grid gap-1" role="alert">
          {errors.map((e) => (
            <li key={e}>{e}</li>
          ))}
        </ul>
      )}
      {msg && <Note>{msg}</Note>}
      <div class="adm-savebar">
        <button class="adm-btn adm-btn-primary" type="submit" disabled={busy}>
          {busy ? 'Working…' : 'Save'}
        </button>
        <button
          type="button"
          class="adm-btn adm-btn-secondary"
          disabled={busy}
          onClick={() => {
            setForm(null);
            setErrors([]);
            setMsg(null);
          }}
        >
          Cancel
        </button>
      </div>
    </form>
  );
}
