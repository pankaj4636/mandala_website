import { useEffect, useState } from 'preact/hooks';
import { cartSubtotal, loadCart, type CartItem } from '@/lib/cart';
import {
  EMPTY_CHECKOUT,
  INDIAN_STATES,
  cleanCheckout,
  isValid,
  validateCheckout,
  type CheckoutErrors,
  type CheckoutField,
  type CheckoutInput,
} from '@/lib/checkout-form';
import { formatINR } from '@/lib/money';
import { loadPrefill } from '@/lib/prefill';
import { quoteShipping, type ShippingSettings } from '@/lib/shipping';

interface Quote {
  subtotalPaise: number;
  discountPaise: number;
  shippingPaise: number;
  totalPaise: number;
  offerName: string | null;
  codeMessage: string | null;
}

interface Props {
  shipping: ShippingSettings;
}

const FIELD = 'mt-1 w-full rounded-image border border-hairline bg-canvas px-3 py-3 text-base';

export default function CheckoutForm({ shipping }: Props) {
  const [cart, setCart] = useState<CartItem[] | null>(null);
  const [form, setForm] = useState<CheckoutInput>(EMPTY_CHECKOUT);
  const [errors, setErrors] = useState<CheckoutErrors>({});
  const [busy, setBusy] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const [codeInput, setCodeInput] = useState('');
  const [appliedCode, setAppliedCode] = useState('');
  const [quote, setQuote] = useState<Quote | null>(null);
  const [quoting, setQuoting] = useState(false);

  useEffect(() => {
    setCart(loadCart());
    // signed-in customers get their default address filled in (FR-AC-04); typed values are never overwritten
    setForm((f) => ({
      ...EMPTY_CHECKOUT,
      ...loadPrefill(),
      ...Object.fromEntries(Object.entries(f).filter(([, v]) => v !== '')),
    }));
  }, []);

  // Server-side price (automatic offers + optional code). Falls back to the local estimate if it is unavailable.
  async function refreshQuote(code: string, items: CartItem[]) {
    setQuoting(true);
    try {
      const res = await fetch('/api/quote', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          items: items.map((c) => ({ variantId: c.variantId, qty: c.qty })),
          ...(code ? { code } : {}),
        }),
      });
      if (res.ok) setQuote((await res.json()) as Quote);
    } catch {
      /* keep the estimate */
    } finally {
      setQuoting(false);
    }
  }

  useEffect(() => {
    if (cart && cart.length > 0) void refreshQuote(appliedCode, cart);
  }, [cart, appliedCode]);

  if (cart === null) return <p class="text-muted">Loading…</p>;
  if (cart.length === 0) {
    return (
      <p>
        Your cart is empty.{' '}
        <a class="underline underline-offset-4" href="/collection">
          Browse the collection
        </a>
        .
      </p>
    );
  }

  const sub = cartSubtotal(cart);
  const est = quoteShipping(
    cart.map((c) => c.sizeBand),
    sub,
    shipping,
  );
  const discount = quote?.discountPaise ?? 0;
  const shippingPaise = quote ? quote.shippingPaise : est.shippingPaise;
  const total = quote ? quote.totalPaise : sub + est.shippingPaise;

  const set = (k: CheckoutField) => (e: Event) => {
    const value = (e.target as HTMLInputElement).value;
    setForm((f) => ({ ...f, [k]: value }));
    if (errors[k]) setErrors((x) => ({ ...x, [k]: undefined }));
  };

  async function submit(e: Event) {
    e.preventDefault();
    const clean = cleanCheckout(form);
    const found = validateCheckout(clean);
    setErrors(found);
    if (!isValid(found)) {
      document.getElementById(`f-${Object.keys(found)[0]}`)?.focus();
      return;
    }
    setBusy(true);
    setServerError(null);
    try {
      const res = await fetch('/api/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customer: clean,
          items: (cart ?? []).map((c) => ({ variantId: c.variantId, qty: c.qty })),
          // the server re-checks the code; without it the customer would be charged without the discount they saw
          ...(appliedCode ? { code: appliedCode } : {}),
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        fieldErrors?: CheckoutErrors;
        redirect?: string;
      };
      if (!res.ok) {
        if (data.fieldErrors) setErrors(data.fieldErrors);
        setServerError(data.error ?? 'We could not start your payment. Please try again.');
        return;
      }
      if (data.redirect) window.location.href = data.redirect;
    } catch {
      setServerError('Network problem. Your cart is safe, please try again.');
    } finally {
      setBusy(false);
    }
  }

  const field = (k: CheckoutField, label: string, props: Record<string, string> = {}) => (
    <label class="block text-sm" for={`f-${k}`}>
      {label}
      <input
        id={`f-${k}`}
        name={k}
        value={form[k]}
        onInput={set(k)}
        class={FIELD}
        aria-invalid={errors[k] ? 'true' : undefined}
        aria-describedby={errors[k] ? `e-${k}` : undefined}
        {...props}
      />
      {errors[k] && (
        <span id={`e-${k}`} class="mt-1 block text-sm text-danger">
          {errors[k]}
        </span>
      )}
    </label>
  );

  return (
    <form onSubmit={submit} noValidate class="grid gap-10 lg:grid-cols-[1.4fr_1fr]">
      <div class="grid gap-4">
        <h2 class="text-2xl">Delivery details</h2>
        {field('name', 'Full name', { autocomplete: 'name' })}
        <div class="grid gap-4 sm:grid-cols-2">
          {field('email', 'Email', { type: 'email', autocomplete: 'email', inputmode: 'email' })}
          {field('phone', 'Phone (for the courier)', { type: 'tel', autocomplete: 'tel', inputmode: 'tel' })}
        </div>
        {field('line1', 'Address line 1', { autocomplete: 'address-line1' })}
        {field('line2', 'Address line 2 (optional)', { autocomplete: 'address-line2' })}
        <div class="grid gap-4 sm:grid-cols-3">
          {field('city', 'City', { autocomplete: 'address-level2' })}
          <label class="block text-sm" for="f-state">
            State
            <select
              id="f-state"
              name="state"
              value={form.state}
              onChange={set('state')}
              class={FIELD}
              aria-invalid={errors.state ? 'true' : undefined}
            >
              <option value="">Choose…</option>
              {INDIAN_STATES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
            {errors.state && <span class="mt-1 block text-sm text-danger">{errors.state}</span>}
          </label>
          {field('pincode', 'PIN code', {
            inputmode: 'numeric',
            autocomplete: 'postal-code',
            maxlength: '6',
          })}
        </div>
        <label class="block text-sm" for="f-giftNote">
          Gift note (optional)
          <textarea
            id="f-giftNote"
            name="giftNote"
            rows={3}
            maxLength={500}
            value={form.giftNote}
            onInput={set('giftNote')}
            class={FIELD}
          />
          {errors.giftNote && <span class="mt-1 block text-sm text-danger">{errors.giftNote}</span>}
        </label>
      </div>

      <aside class="h-fit rounded-image border border-hairline bg-surface p-6 lg:sticky lg:top-28">
        <h2 class="text-2xl">Your order</h2>
        <ul class="mt-4 grid gap-2 text-sm">
          {cart.map((c) => (
            <li key={c.variantId} class="flex justify-between gap-3">
              <span>
                {c.title}{' '}
                <span class="text-muted">
                  · {c.variantLabel}
                  {c.qty > 1 ? ` × ${c.qty}` : ''}
                </span>
              </span>
              <span class="tabular-nums">{formatINR(c.pricePaise * c.qty)}</span>
            </li>
          ))}
        </ul>
        <dl class="mt-4 grid grid-cols-[1fr_auto] gap-y-2 border-t border-hairline pt-4 text-sm">
          <dt class="text-muted">Subtotal</dt>
          <dd class="text-right tabular-nums">{formatINR(sub)}</dd>
          {discount > 0 && (
            <>
              <dt class="text-muted">Discount</dt>
              <dd class="text-right tabular-nums">−{formatINR(discount)}</dd>
            </>
          )}
          <dt class="text-muted">Shipping</dt>
          <dd class="text-right tabular-nums">{shippingPaise === 0 ? 'Free' : formatINR(shippingPaise)}</dd>
          <dt class="border-t border-hairline pt-2 text-base">Total</dt>
          <dd class="border-t border-hairline pt-2 text-right text-base tabular-nums">{formatINR(total)}</dd>
        </dl>
        <div class="mt-4 border-t border-hairline pt-4">
          <label class="block text-sm" for="f-code">
            Discount code
            <span class="mt-1 flex gap-2">
              <input
                id="f-code"
                value={codeInput}
                onInput={(e) => setCodeInput((e.target as HTMLInputElement).value)}
                class={FIELD + ' mt-0 uppercase'}
                autocomplete="off"
              />
              <button
                type="button"
                class="btn btn-ghost shrink-0"
                disabled={quoting || codeInput.trim().length < 4}
                onClick={() => setAppliedCode(codeInput.trim().toUpperCase())}
              >
                Apply
              </button>
            </span>
          </label>
          <p class="mt-2 text-sm" role="status" aria-live="polite">
            {quote?.codeMessage ?? (quote?.offerName ? `Offer applied: ${quote.offerName}` : '')}
          </p>
        </div>
        <p class="mt-3 text-sm text-muted">The final total is confirmed by our server before you pay.</p>
        {serverError && (
          <p role="alert" class="mt-4 text-sm text-danger">
            {serverError}
          </p>
        )}
        <button type="submit" class="btn btn-primary mt-5 w-full" disabled={busy}>
          {busy ? 'Starting payment…' : 'Continue to payment'}
        </button>
        <p class="mt-3 text-center text-xs text-muted">Secure payment by Razorpay: UPI, cards, netbanking.</p>
      </aside>
    </form>
  );
}
