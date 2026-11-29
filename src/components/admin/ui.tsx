/** Small shared pieces for the admin tabs. */
import type { ComponentChildren } from 'preact';

const TONE = {
  good: 'adm-tone-good',
  info: 'adm-tone-info',
  warn: 'adm-tone-warn',
  bad: 'adm-tone-bad',
  quiet: 'adm-tone-quiet',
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
  return <span class={`adm-badge ${TONE[tone]}`}>{children}</span>;
}

export function StatusBadge({ status, label }: { status: string; label?: string }) {
  return <Badge tone={STATUS_TONE[status] ?? 'quiet'}>{label ?? status.replaceAll('_', ' ')}</Badge>;
}

/** Friendly placeholder for a list or panel with nothing in it. */
export function EmptyState({ title, hint }: { title: string; hint?: string }) {
  return (
    <div class="adm-empty">
      <p class="adm-empty-title">{title}</p>
      {hint && (
        <p class="adm-muted adm-small" style={{ margin: '0.35rem 0 0' }}>
          {hint}
        </p>
      )}
    </div>
  );
}

/** Page title block: small gold eyebrow, serif title, optional one-line description, actions on the right. */
export function PageHeader({
  title,
  eyebrow,
  sub,
  children,
}: {
  title: string;
  eyebrow?: string;
  sub?: ComponentChildren;
  children?: ComponentChildren;
}) {
  return (
    <header class="adm-head">
      <div>
        {eyebrow && <p class="adm-eyebrow">{eyebrow}</p>}
        <h1 class="adm-title">{title}</h1>
        {sub && <p class="adm-sub">{sub}</p>}
      </div>
      {children && (
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.5rem' }}>
          {children}
        </div>
      )}
    </header>
  );
}

/** A short status or error message. Use `bad` for failures so they read as errors, not as news. */
export function Note({ children, bad = false }: { children: ComponentChildren; bad?: boolean }) {
  return (
    <p class={`adm-note${bad ? 'adm-note-bad' : ''}`} role={bad ? 'alert' : 'status'}>
      {children}
    </p>
  );
}

/** Skeleton placeholder shown while a tab fetches its data. */
export function Loading({ rows = 3 }: { rows?: number }) {
  return (
    <div role="status" aria-label="Loading" style={{ display: 'grid', gap: '0.75rem' }}>
      <div class="adm-skel" style={{ height: '2.5rem', width: '14rem' }} />
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} class="adm-skel" style={{ height: '4.25rem' }} />
      ))}
    </div>
  );
}
