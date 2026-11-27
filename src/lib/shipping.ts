/**
 * Shipping (FR-CO-04): a rate per artwork size band; the order ships as one parcel,
 * so the charge is the rate of the largest band in the cart. Free above the
 * admin-set threshold (compared with the subtotal after discount).
 */
import { assertPaise, type Paise } from './money';

export type SizeBand = 'S' | 'M' | 'L';

export interface ShippingSettings {
  rates_paise: Record<SizeBand, Paise>;
  /** null disables free shipping */
  free_threshold_paise: Paise | null;
}

const BAND_ORDER: readonly SizeBand[] = ['S', 'M', 'L'];

export function largestBand(bands: readonly SizeBand[]): SizeBand | null {
  let best = -1;
  for (const b of bands) best = Math.max(best, BAND_ORDER.indexOf(b));
  return best < 0 ? null : (BAND_ORDER[best] ?? null);
}

export interface ShippingQuote {
  shippingPaise: Paise;
  free: boolean;
  /** paise still needed to unlock free shipping, or null if not applicable */
  awayFromFreePaise: Paise | null;
}

export function quoteShipping(
  bands: readonly SizeBand[],
  discountedSubtotalPaise: Paise,
  settings: ShippingSettings,
  opts: { freeShippingOffer?: boolean } = {},
): ShippingQuote {
  assertPaise(discountedSubtotalPaise, 'subtotal');
  const band = largestBand(bands);
  if (band === null) return { shippingPaise: 0, free: false, awayFromFreePaise: null };

  const rate = settings.rates_paise[band];
  assertPaise(rate, `rate for band ${band}`);

  const threshold = settings.free_threshold_paise;
  const overThreshold = threshold !== null && discountedSubtotalPaise >= threshold;
  if (opts.freeShippingOffer || overThreshold) {
    return { shippingPaise: 0, free: true, awayFromFreePaise: null };
  }
  return {
    shippingPaise: rate,
    free: false,
    awayFromFreePaise: threshold === null ? null : threshold - discountedSubtotalPaise,
  };
}
