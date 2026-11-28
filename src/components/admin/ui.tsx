/** Small shared pieces for the admin tabs. */
import type { ComponentChildren } from 'preact';

const TONE = {
  good: 'bg-emerald-50 text-emerald-900 ring-emerald-200',
  info: 'bg-sky-50 text-sky-900 ring-sky-200',
  warn: 'bg-amber-50 text-amber-900 ring-amber-200',
  bad: 'bg-red-50 text-red-900 ring-red-200',
  quiet: 'bg-ivory text-muted ring-hairline',
} as const;
export type Tone = keyof typeof TONE;

/** Order statuses and artwork statuses mapped to a colour; anything unknown is quiet grey. */
const STATUS_TONE: Record<string, Tone> = {
  paid: 'good',
  delivered: 'good',
  published: 'good',
  packed: 'info',
  shipped: 'info',
  pending_payment: 'warn',
  draft: 'warn',
  cancelled: 'bad',
  refunded: 'bad',
  sold: 'quiet',
};

export function Badge({ tone = 'quiet', children }: { tone?: Tone; children: ComponentChildren }) {
  return (
    <span
      class={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${TONE[tone]}`}
    >
      {children}
    </span>
  );
}

export function StatusBadge({ status, label }: { status: string; label?: string }) {
  return <Badge tone={STATUS_TONE[status] ?? 'quiet'}>{label ?? status.replaceAll('_', ' ')}</Badge>;
}

/** Friendly placeholder for a list or panel with nothing in it. */
export function EmptyState({ title, hint }: { title: string; hint?: string }) {
  return (
    <div class="rounded-image border border-dashed border-hairline bg-surface px-6 py-10 text-center">
      <p class="font-heading text-xl">{title}</p>
      {hint && <p class="mt-1 text-sm text-muted">{hint}</p>}
    </div>
  );
}
