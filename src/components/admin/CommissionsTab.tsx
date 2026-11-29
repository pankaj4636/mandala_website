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
import { EmptyState, Loading, Note, PageHeader, Badge, type Tone } from './ui';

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

const FIELD = 'adm-input';
const TONE: Record<CommissionStatus, Tone> = {
  new: 'warn',
  quoted: 'info',
  advance_paid: 'info',
  in_progress: 'info',
  sketch_approved: 'info',
  completed: 'good',
  declined: 'bad',
};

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
    setLink(null); // a payment link belongs to one request: never show it under another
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

  if (!rows) return msg ? <Note bad>{msg}</Note> : <Loading />;
  return (
    <div class="grid gap-6">
      <PageHeader
        title="Commissions"
        eyebrow="Custom work"
        sub={`${shown.length} ${shown.length === 1 ? 'request' : 'requests'}`}
      >
        <select
          class={`${FIELD} adm-input-auto`}
          value={filter}
          aria-label="Filter by status"
          onChange={(e) =>
            setFilter((e.currentTarget as HTMLSelectElement).value as CommissionStatus | 'all')
          }
        >
          <option value="all">All statuses</option>
          {COMMISSION_STATUSES.map((s) => (
            <option key={s} value={s}>
              {COMMISSION_LABEL[s]}
            </option>
          ))}
        </select>
      </PageHeader>
      <div class="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <ul class="adm-list adm-enter-2">
          {shown.map((r) => (
            <li key={r.id}>
              <button class="adm-row" aria-pressed={open === r.id} onClick={() => select(r)}>
                <span class="min-w-0">
                  <span class="adm-row-title">
                    {r.ref}{' '}
                    <span class="adm-muted" style={{ fontWeight: 400 }}>
                      · {r.name}
                    </span>
                  </span>
                  <span class="adm-row-meta">
                    {new Date(r.created_at).toLocaleDateString('en-IN')} · {r.occasion ?? 'no occasion'}
                  </span>
                </span>
                <Badge tone={TONE[r.status] ?? 'quiet'}>{COMMISSION_LABEL[r.status]}</Badge>
              </button>
            </li>
          ))}
          {shown.length === 0 && <li class="adm-muted px-5 py-8 text-center">No requests.</li>}
        </ul>
        <div class="adm-sticky">
          {!current && (
            <div class="hidden lg:block">
              <EmptyState title="Select a request" hint="Its details, quote and payment links appear here." />
            </div>
          )}
          {current && (
            <section key={current.id} class="adm-card adm-pad adm-enter grid gap-5">
              <div class="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p class="adm-eyebrow">{current.ref}</p>
                  <h2 class="adm-h2">{current.name}</h2>
                </div>
                <Badge tone={TONE[current.status] ?? 'quiet'}>{COMMISSION_LABEL[current.status]}</Badge>
              </div>
              <p class="adm-muted m-0 text-sm">
                {current.email} · {current.phone} ·{' '}
                <a
                  class="adm-link"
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
              <dl class="adm-kv">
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
                    <>
                      <dt key={`${k}-t`}>{k}</dt>
                      <dd key={`${k}-d`}>{v}</dd>
                    </>
                  ))}
              </dl>
              {(current.reference_urls.length > 0 || current.sketch_url) && (
                <p class="m-0 flex flex-wrap gap-3 text-sm">
                  {current.reference_urls.map((u, i) => (
                    <a key={u} class="adm-link" href={u} target="_blank" rel="noopener">
                      Reference {i + 1}
                    </a>
                  ))}
                  {current.sketch_url && (
                    <a class="adm-link" href={current.sketch_url} target="_blank" rel="noopener">
                      Sketch
                    </a>
                  )}
                </p>
              )}
              <hr class="adm-divider" />
              <div class="grid gap-4">
                <label class="adm-field">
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
                  <label class="adm-field">
                    Quote (₹)
                    <input
                      class={FIELD}
                      inputMode="decimal"
                      value={edit.quote}
                      onInput={(e) =>
                        setEdit({ ...edit, quote: (e.currentTarget as HTMLInputElement).value })
                      }
                    />
                  </label>
                  <label class="adm-field">
                    Advance (₹)
                    <input
                      class={FIELD}
                      inputMode="decimal"
                      value={edit.advance}
                      onInput={(e) =>
                        setEdit({ ...edit, advance: (e.currentTarget as HTMLInputElement).value })
                      }
                    />
                  </label>
                </div>
                <label class="adm-field">
                  Private notes
                  <textarea
                    class={FIELD}
                    rows={3}
                    value={edit.notes}
                    onInput={(e) =>
                      setEdit({ ...edit, notes: (e.currentTarget as HTMLTextAreaElement).value })
                    }
                  />
                </label>
                <div class="flex flex-wrap gap-2">
                  <button class="adm-btn adm-btn-primary" onClick={() => void save()}>
                    Save
                  </button>
                  <button class="adm-btn adm-btn-secondary" onClick={() => void makeLink('advance')}>
                    Advance payment link
                  </button>
                  <button class="adm-btn adm-btn-secondary" onClick={() => void makeLink('balance')}>
                    Balance payment link
                  </button>
                </div>
                {link && (
                  <p class="adm-note m-0 text-sm break-all">
                    <a class="adm-link" href={link} target="_blank" rel="noreferrer">
                      {link}
                    </a>
                  </p>
                )}
                {msg && <Note>{msg}</Note>}
              </div>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
