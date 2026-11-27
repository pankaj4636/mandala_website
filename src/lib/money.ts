/**
 * Money helpers. All amounts are integer paise (SRS §7); never floats.
 * Display uses ₹ with Indian digit grouping, e.g. ₹12,500 (SRS §9).
 */

export type Paise = number;

const inr = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});

/** Throws unless the value is a safe, non-negative integer number of paise. */
export function assertPaise(value: number, label = 'amount'): asserts value is Paise {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new RangeError(`${label} must be a non-negative integer number of paise, got ${value}`);
  }
}

export function rupeesToPaise(rupees: number): Paise {
  const paise = Math.round(rupees * 100);
  assertPaise(paise);
  return paise;
}

/** ₹12,500 — whole rupees drop the decimals; ₹99.50 keeps them. */
export function formatINR(paise: Paise): string {
  assertPaise(paise);
  const rupees = paise / 100;
  if (paise % 100 === 0) {
    return inr.format(rupees).replace(/\.00$/, '');
  }
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(rupees);
}

/** Percentage of an amount, rounded down to whole paise (never over-discount). */
export function percentOf(paise: Paise, percent: number): Paise {
  assertPaise(paise);
  if (!(percent >= 0 && percent <= 100)) throw new RangeError(`percent must be 0–100, got ${percent}`);
  return Math.floor((paise * percent) / 100);
}
