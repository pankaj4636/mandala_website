import { useEffect, useState } from 'preact/hooks';
import type { TabProps } from './types';
import { EmptyState, Loading, Note, PageHeader } from './ui';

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
  const [msg, setMsg] = useState<string | null>(null);

  const load = async () => {
    const { data, error } = await db
      .from('reviews')
      .select('*, artworks(title)')
      .order('created_at', { ascending: false })
      .limit(200);
    if (error) setMsg('Could not load the reviews.');
    setRows((data ?? []) as unknown as Row[]);
  };
  useEffect(() => void load(), []);

  async function setApproved(id: string, approved: boolean) {
    setMsg(null);
    const { error } = await db.from('reviews').update({ approved }).eq('id', id);
    if (error) setMsg('Could not update that review.');
    await load();
  }
  async function remove(id: string) {
    if (!confirm('Delete this review for good?')) return;
    setMsg(null);
    const { error } = await db.from('reviews').delete().eq('id', id);
    if (error) setMsg('Could not delete that review.');
    await load();
  }

  if (!rows) return <Loading />;
  const shown = rows.filter((r) => (show === 'waiting' ? !r.approved : r.approved));
  return (
    <div class="grid max-w-3xl gap-6">
      <PageHeader
        title="Reviews and photos"
        eyebrow="Community"
        sub={`${shown.length} ${show === 'waiting' ? 'waiting for approval' : 'published'}`}
      >
        <select
          class="adm-input adm-input-auto"
          value={show}
          aria-label="Show"
          onChange={(e) => setShow((e.currentTarget as HTMLSelectElement).value as 'waiting' | 'approved')}
        >
          <option value="waiting">Waiting for approval</option>
          <option value="approved">Published</option>
        </select>
      </PageHeader>
      {msg && <Note bad>{msg}</Note>}
      <ul class="adm-enter-2 grid gap-4">
        {shown.map((r) => (
          <li key={r.id} class="adm-card adm-pad grid gap-3">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <p class="m-0">
                <strong>{r.first_name}</strong>
                {r.city ? <span class="adm-muted">, {r.city}</span> : ''}
              </p>
              <span
                style={{ color: 'var(--a-gold)', letterSpacing: '0.1em' }}
                role="img"
                aria-label={`${r.rating} out of 5 stars`}
              >
                {'★'.repeat(r.rating)}
                <span style={{ color: 'var(--a-line-strong)' }}>{'★'.repeat(5 - r.rating)}</span>
              </span>
            </div>
            <p class="adm-muted adm-small m-0">{r.artworks?.title ?? 'artwork removed'}</p>
            {r.text && <p class="m-0 whitespace-pre-wrap">{r.text}</p>}
            {r.photo_url && (
              <a
                class="adm-link"
                style={{ justifySelf: 'start' }}
                href={r.photo_url}
                target="_blank"
                rel="noopener"
              >
                View buyer photo
              </a>
            )}
            <div
              class="flex flex-wrap items-center gap-2 border-t pt-3"
              style={{ borderColor: 'var(--a-line)' }}
            >
              {r.approved ? (
                <button
                  class="adm-btn adm-btn-secondary adm-btn-sm"
                  onClick={() => void setApproved(r.id, false)}
                >
                  Unpublish
                </button>
              ) : (
                <button
                  class="adm-btn adm-btn-primary adm-btn-sm"
                  onClick={() => void setApproved(r.id, true)}
                >
                  Approve
                </button>
              )}
              <button class="adm-btn adm-btn-danger adm-btn-sm" onClick={() => void remove(r.id)}>
                Delete
              </button>
            </div>
          </li>
        ))}
        {shown.length === 0 && (
          <li>
            <EmptyState
              title="Nothing here"
              hint={show === 'waiting' ? 'No reviews are waiting for approval.' : 'No published reviews yet.'}
            />
          </li>
        )}
      </ul>
    </div>
  );
}
