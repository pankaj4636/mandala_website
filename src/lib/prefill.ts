/**
 * Checkout prefill from the signed-in customer's default address (FR-AC-04). Kept in localStorage on the
 * customer's own device so the checkout page does not need the Supabase client. Cleared on sign-out.
 */
import { EMPTY_CHECKOUT, type CheckoutInput } from './checkout-form';

export const PREFILL_KEY = 'ma-prefill-v1';

const FIELDS = Object.keys(EMPTY_CHECKOUT) as (keyof CheckoutInput)[];

/** Only known string fields survive, so stored junk can never reach the form. */
export function parsePrefill(raw: string | null): Partial<CheckoutInput> {
  if (!raw) return {};
  try {
    const data = JSON.parse(raw) as Record<string, unknown>;
    const out: Partial<CheckoutInput> = {};
    for (const k of FIELDS) if (typeof data[k] === 'string') out[k] = (data[k] as string).slice(0, 500);
    return out;
  } catch {
    return {};
  }
}

export function savePrefill(
  v: Partial<CheckoutInput>,
  storage: Pick<Storage, 'setItem'> | null = safe(),
): void {
  try {
    storage?.setItem(PREFILL_KEY, JSON.stringify(v));
  } catch {
    /* private mode: nothing is remembered */
  }
}

export function loadPrefill(storage: Pick<Storage, 'getItem'> | null = safe()): Partial<CheckoutInput> {
  try {
    return parsePrefill(storage?.getItem(PREFILL_KEY) ?? null);
  } catch {
    return {};
  }
}

export function clearPrefill(storage: Pick<Storage, 'removeItem'> | null = safe()): void {
  try {
    storage?.removeItem(PREFILL_KEY);
  } catch {
    /* ignore */
  }
}

function safe(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}
