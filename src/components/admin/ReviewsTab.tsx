import { useEffect, useState } from 'preact/hooks';
import type { TabProps } from './types';

interface Row {
  id: string;
  rating: number;
  text: string | null;
  photo_url: string | null;
  first_name: string;
  city: string | null;
  approved: boolean;
  created_at: string;
  artworks: { title: string } | null;
}

export default function ReviewsTab({ db }: TabProps) {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [show, setShow] = useState<'waiting' | 'approved'>('waiting');

  const load = async () => {
    const { data } = await db
      .from('reviews')
      .select('*, artworks(title)')
      .order('created_at', { ascending: false })
      .limit(200);
    setRows((data ?? []) as unknown as Row[]);
  };
  useEffect(() => void load(), []);

  async function setApproved(id: string, approved: boolean) {
    await db.from('reviews').update({ approved }).eq('id', id);
    await load();
  }
  async function remove(id: string) {
    if (!confirm('Delete this review for good?')) return;
    await db.from('reviews').delete().eq('id', id);
    await load();
  }

  if (!rows) return <p>Loading…</p>;
  const shown = rows.filter((r) => (show === 'waiting' ? !r.approved : r.approved));
  return (
    <div class="grid max-w-3xl gap-4">
      <div class="flex items-center gap-3">
        <h1 class="text-2xl">Reviews and photos</h1>
        <select
          class="bg-canvas rounded-image border border-hairline px-3 py-2"
          value={show}
          aria-label="Show"
          onChange={(e) => setShow((e.currentTarget as HTMLSelectElement).value as 'waiting' | 'approved')}
        >
          <option value="waiting">Waiting for approval</option>
          <option value="approved">Published</option>
        </select>
      </div>
      <ul class="grid gap-3">
        {shown.map((r) => (
          <li key={r.id} class="rounded-image border border-hairline p-3">
            <p>
              <strong>{r.first_name}</strong>
              {r.city ? `, ${r.city}` : ''} · {'★'.repeat(r.rating)}
              {'☆'.repeat(5 - r.rating)} ·{' '}
              <span class="text-sm text-muted">{r.artworks?.title ?? 'artwork removed'}</span>
            </p>
            {r.text && <p class="mt-1 whitespace-pre-wrap">{r.text}</p>}
            {r.photo_url && (
              <p class="mt-1 text-sm">
                <a class="underline" href={r.photo_url} target="_blank" rel="noopener">
                  Buyer photo
                </a>
              </p>
            )}
            <p class="mt-2 flex gap-3 text-sm">
              {r.approved ? (
                <button class="underline" onClick={() => void setApproved(r.id, false)}>
                  Unpublish
                </button>
              ) : (
                <button class="btn btn-primary" onClick={() => void setApproved(r.id, true)}>
                  Approve
                </button>
              )}
              <button class="underline" onClick={() => void remove(r.id)}>
                Delete
              </button>
            </p>
          </li>
        ))}
        {shown.length === 0 && <li class="text-muted">Nothing here.</li>}
      </ul>
    </div>
  );
}
