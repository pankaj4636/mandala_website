/** How a commission request reads to the customer (FR-AC-08). Kinder wording than the admin's status names. */
export interface CommissionHistoryRow {
  id: string;
  ref: string;
  status: string;
  occasion: string | null;
  size: string | null;
  quote_paise: number | null;
  advance_paise: number | null;
  created_at: string;
}

const STEP: Record<string, { label: string; next: string }> = {
  new: { label: 'Received', next: 'The artist will review it and send you a quote on WhatsApp.' },
  quoted: { label: 'Quote sent', next: 'Pay the advance with the link the artist sent to start.' },
  advance_paid: { label: 'Advance received', next: 'The artist will share a sketch for your approval.' },
  in_progress: { label: 'In progress', next: 'Your mandala is being made.' },
  sketch_approved: { label: 'Sketch approved', next: 'The final piece is being made.' },
  completed: { label: 'Completed', next: 'Thank you for commissioning a mandala.' },
  declined: { label: 'Could not take this on', next: 'The artist will explain on WhatsApp.' },
};

export const describeCommission = (status: string): { label: string; next: string } =>
  STEP[status] ?? { label: 'Received', next: 'The artist will be in touch.' };

/** What is still to pay once the advance is in; null until there is a quote. */
export function balancePaise(
  r: Pick<CommissionHistoryRow, 'status' | 'quote_paise' | 'advance_paise'>,
): number | null {
  if (!r.quote_paise) return null;
  const paid = ['advance_paid', 'in_progress', 'sketch_approved', 'completed'].includes(r.status)
    ? (r.advance_paise ?? 0)
    : 0;
  return Math.max(r.quote_paise - paid, 0);
}
