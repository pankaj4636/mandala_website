import { useEffect, useState } from 'preact/hooks';
import {
  COMMISSION_LABEL,
  COMMISSION_STATUSES,
  paiseToRupees,
  planCommissionEdit,
  type CommissionStatus,
} from '@/lib/admin-commissions';
import { waLink } from '@/lib/whatsapp';
import type { TabProps } from './types';

interface Row {
  id: string;
  ref: string;
  status: CommissionStatus;
  name: string;
  phone: string;
  email: string;
  occasion: string | null;
  size: string | null;
  colours: string | null;
  meaning: string | null;
  budget_band: string | null;
  deadline: string | null;
  sketch_url: string | null;
  reference_urls: string[];
  quote_paise: number | null;
  advance_paise: number | null;
  notes: string | null;
  created_at: string;
}

const FIELD = 'w-full rounded-image border border-hairline bg-canvas px-3 py-2 text-base';

export default function CommissionsTab({ db }: TabProps) {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [filter, setFilter] = useState<CommissionStatus | 'all'>('all');
  const [open, setOpen] = useState<string | null>(null);
  const [edit, setEdit] = useState({ status: 'new' as CommissionStatus, quote: '', advance: '', notes: '' });
  const [msg, setMsg] = useState<string | null>(null);
  const [link, setLink] = useState<string | null>(null);

  async function makeLink(kind: 'advance' | 'balance') {
    setMsg(null);
    const session = (await db.auth.getSession()).data.session;
    const res = await fetch('/api/admin/commission-link', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session?.access_token ?? ''}` },
      body: JSON.stringify({ commissionId: open, kind }),
    });
    const body = (await res.json()) as { error?: string; url?: string; amountPaise?: number };
    if (!res.ok || !body.url) return setMsg(body.error ?? 'Could not create the link.');
    setLink(body.url);
    setMsg(
      `Link ready for ₹${((body.amountPaise ?? 0) / 100).toLocaleString('en-IN')}. Save the quote first if you just changed it.`,
    );
    await load();
  }

  const load = async () => {
    const { data, error } = await db
      .from('commissions')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(300);
    if (error) return setMsg('Could not load requests.');
    setRows(data as unknown as Row[]);
  };
  useEffect(() => void load(), []);

  const select = (r: Row) => {
    setOpen(r.id);
    setMsg(null);
    setEdit({
      status: r.status,
      quote: paiseToRupees(r.quote_paise),
      advance: paiseToRupees(r.advance_paise),
      notes: r.notes ?? '',
    });
  };
  const current = rows?.find((r) => r.id === open) ?? null;
  const shown = (rows ?? []).filter((r) => filter === 'all' || r.status === filter);

  async function save() {
    if (!current) return;
    const plan = planCommissionEdit(edit);
    if (!plan.ok) return setMsg(plan.error);
    const { error } = await db.from('commissions').update(plan.patch).eq('id', current.id);
    if (error) return setMsg('Could not save.');
    setMsg('Saved.');
    await load();
  }

  if (!rows) return <p>{msg ?? 'Loading…'}</p>;
  return (
    <div class="grid gap-4 lg:grid-cols-[1fr_1fr]">
      <section>
        <div class="flex flex-wrap items-center gap-2">
          <h1 class="text-2xl">Commissions</h1>
          <select
            class={FIELD + ' !w-auto'}
            value={filter}
            aria-label="Filter by status"
            onChange={(e) =>
              setFilter((e.currentTarget as HTMLSelectElement).value as CommissionStatus | 'all')
            }
          >
            <option value="all">All</option>
            {COMMISSION_STATUSES.map((s) => (
              <option key={s} value={s}>
                {COMMISSION_LABEL[s]}
              </option>
            ))}
          </select>
        </div>
        <ul class="mt-3 divide-y divide-hairline border-y border-hairline">
          {shown.map((r) => (
            <li key={r.id}>
              <button
                class={`flex min-h-12 w-full items-center justify-between gap-3 px-2 py-2 text-left ${open === r.id ? 'bg-surface' : ''}`}
                onClick={() => select(r)}
              >
                <span>
                  <strong>{r.ref}</strong> · {r.name}
                  <br />
                  <span class="text-sm text-muted">
                    {new Date(r.created_at).toLocaleDateString('en-IN')} · {r.occasion ?? 'no occasion'}
                  </span>
                </span>
                <span class="text-sm">{COMMISSION_LABEL[r.status]}</span>
              </button>
            </li>
          ))}
          {shown.length === 0 && <li class="py-6 text-muted">No requests.</li>}
        </ul>
      </section>
      {current && (
        <section class="rounded-image border border-hairline bg-surface p-4">
          <h2 class="text-xl">
            {current.ref}: {current.name}
          </h2>
          <p class="mt-2 text-sm">
            {current.email} · {current.phone} ·{' '}
            <a
              class="underline"
              href={waLink(
                current.phone.replace('+', ''),
                `Hi ${current.name}, about your commission request ${current.ref}`,
              )}
              target="_blank"
              rel="noopener"
            >
              WhatsApp
            </a>
          </p>
          <dl class="mt-3 grid gap-1 text-sm">
            {(
              [
                ['Occasion', current.occasion],
                ['Size', current.size],
                ['Colours', current.colours],
                ['Meaning', current.meaning],
                ['Budget', current.budget_band],
                ['Needed by', current.deadline],
              ] as const
            )
              .filter(([, v]) => v)
              .map(([k, v]) => (
                <div key={k}>
                  <dt class="inline font-medium">{k}: </dt>
                  <dd class="inline whitespace-pre-wrap">{v}</dd>
                </div>
              ))}
          </dl>
          {(current.reference_urls.length > 0 || current.sketch_url) && (
            <p class="mt-3 flex flex-wrap gap-3 text-sm">
              {current.reference_urls.map((u, i) => (
                <a key={u} class="underline" href={u} target="_blank" rel="noopener">
                  Reference {i + 1}
                </a>
              ))}
              {current.sketch_url && (
                <a class="underline" href={current.sketch_url} target="_blank" rel="noopener">
                  Sketch
                </a>
              )}
            </p>
          )}
          <div class="mt-4 grid gap-3">
            <label class="text-sm">
              Status
              <select
                class={FIELD}
                value={edit.status}
                onChange={(e) =>
                  setEdit({
                    ...edit,
                    status: (e.currentTarget as HTMLSelectElement).value as CommissionStatus,
                  })
                }
              >
                {COMMISSION_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {COMMISSION_LABEL[s]}
                  </option>
                ))}
              </select>
            </label>
            <div class="grid gap-3 sm:grid-cols-2">
              <label class="text-sm">
                Quote (₹)
                <input
                  class={FIELD}
                  inputMode="decimal"
                  value={edit.quote}
                  onInput={(e) => setEdit({ ...edit, quote: (e.currentTarget as HTMLInputElement).value })}
                />
              </label>
              <label class="text-sm">
                Advance (₹)
                <input
                  class={FIELD}
                  inputMode="decimal"
                  value={edit.advance}
                  onInput={(e) => setEdit({ ...edit, advance: (e.currentTarget as HTMLInputElement).value })}
                />
              </label>
            </div>
            <label class="text-sm">
              Private notes
              <textarea
                class={FIELD}
                rows={3}
                value={edit.notes}
                onInput={(e) => setEdit({ ...edit, notes: (e.currentTarget as HTMLTextAreaElement).value })}
              />
            </label>
            <button class="btn btn-primary justify-self-start" onClick={() => void save()}>
              Save
            </button>
            <div class="flex flex-wrap gap-2">
              <button class="btn btn-secondary" onClick={() => void makeLink('advance')}>
                Advance payment link
              </button>
              <button class="btn btn-secondary" onClick={() => void makeLink('balance')}>
                Balance payment link
              </button>
            </div>
            {link && (
              <p class="text-sm break-all">
                <a class="underline" href={link} target="_blank" rel="noreferrer">
                  {link}
                </a>
              </p>
            )}
            {msg && (
              <p class="text-sm" role="status">
                {msg}
              </p>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
