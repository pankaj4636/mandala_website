/** Admin commission handling (FR-CM-05, FR-AD-05). Pure parsing and labels; the tab does the reads and writes. */
export const COMMISSION_STATUSES = [
  'new',
  'quoted',
  'advance_paid',
  'in_progress',
  'sketch_approved',
  'completed',
  'declined',
] as const;
export type CommissionStatus = (typeof COMMISSION_STATUSES)[number];

export const COMMISSION_LABEL: Record<CommissionStatus, string> = {
  new: 'New',
  quoted: 'Quoted',
  advance_paid: 'Advance paid',
  in_progress: 'In progress',
  sketch_approved: 'Sketch approved',
  completed: 'Completed',
  declined: 'Declined',
};

/** "12,500" or "12500.50" typed in rupees -> paise; empty -> null; anything else -> undefined (invalid). */
export function rupeesToPaise(input: string): number | null | undefined {
  const t = input.trim().replace(/,/g, '');
  if (t === '') return null;
  if (!/^\d{1,8}(\.\d{1,2})?$/.test(t)) return undefined;
  const p = Math.round(Number(t) * 100);
  return p > 0 ? p : undefined;
}

export const paiseToRupees = (p: number | null): string =>
  p === null ? '' : (p / 100).toFixed(p % 100 === 0 ? 0 : 2);

export interface CommissionEdit {
  status: CommissionStatus;
  quote: string;
  advance: string;
  notes: string;
}

export type CommissionPatch =
  | {
      ok: true;
      patch: {
        status: CommissionStatus;
        quote_paise: number | null;
        advance_paise: number | null;
        notes: string | null;
      };
    }
  | { ok: false; error: string };

export function planCommissionEdit(e: CommissionEdit): CommissionPatch {
  if (!COMMISSION_STATUSES.includes(e.status)) return { ok: false, error: 'Unknown status.' };
  const quote = rupeesToPaise(e.quote);
  const advance = rupeesToPaise(e.advance);
  if (quote === undefined)
    return { ok: false, error: 'Enter the quote as a rupee amount, or leave it empty.' };
  if (advance === undefined)
    return { ok: false, error: 'Enter the advance as a rupee amount, or leave it empty.' };
  if (quote !== null && advance !== null && advance > quote)
    return { ok: false, error: 'The advance cannot be more than the quote.' };
  if (e.status === 'quoted' && quote === null)
    return { ok: false, error: 'Add the quote before marking the request as quoted.' };
  return {
    ok: true,
    patch: {
      status: e.status,
      quote_paise: quote,
      advance_paise: advance,
      notes: e.notes.trim().slice(0, 2000) || null,
    },
  };
}
