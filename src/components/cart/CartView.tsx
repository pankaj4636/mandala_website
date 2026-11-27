import { useEffect, useState } from 'preact/hooks';
import { cartSubtotal, itemCount, loadCart, removeItem, saveCart, setQty, type CartItem } from '@/lib/cart';
import { formatINR } from '@/lib/money';
import { quoteShipping, type ShippingSettings } from '@/lib/shipping';

interface Props {
  shipping: ShippingSettings;
  whatsappHref: string;
}

const notify = () => window.dispatchEvent(new Event('ma-cart-change'));

export default function CartView({ shipping, whatsappHref }: Props) {
  const [cart, setCart] = useState<CartItem[] | null>(null);

  useEffect(() => {
    setCart(loadCart());
    const sync = () => setCart(loadCart());
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, []);

  if (cart === null) return <p class="text-muted">Loading your cart…</p>;

  const update = (next: CartItem[]) => {
    setCart(next);
    saveCart(next);
    notify();
  };

  if (cart.length === 0) {
    return (
      <div class="rounded-image border border-hairline bg-surface p-8 text-center">
        <p class="text-xl">Your cart is empty.</p>
        <a href="/collection" class="btn btn-primary mt-5">
          Browse the collection
        </a>
      </div>
    );
  }

  const sub = cartSubtotal(cart);
  const quote = quoteShipping(
    cart.map((c) => c.sizeBand),
    sub,
    shipping,
  );
  const total = sub + quote.shippingPaise;

  return (
    <div class="grid gap-10 lg:grid-cols-[1.6fr_1fr]">
      <ul class="divide-y divide-hairline border-y border-hairline" aria-label="Items in your cart">
        {cart.map((c) => (
          <li key={c.variantId} class="grid grid-cols-[5.5rem_1fr] gap-4 py-5 sm:grid-cols-[7rem_1fr]">
            <a href={`/collection/${c.slug}`} class="block overflow-hidden rounded-image bg-surface">
              {c.imageUrl && (
                <img
                  src={c.imageUrl}
                  alt=""
                  width={240}
                  height={240}
                  class="aspect-square w-full object-cover"
                  loading="lazy"
                />
              )}
            </a>
            <div class="flex flex-col gap-2">
              <div class="flex justify-between gap-4">
                <div>
                  <a href={`/collection/${c.slug}`} class="text-lg hover:text-accent">
                    {c.title}
                  </a>
                  <p class="text-sm text-muted">{c.variantLabel}</p>
                </div>
                <p class="tabular-nums">{formatINR(c.pricePaise * c.qty)}</p>
              </div>
              <div class="mt-auto flex items-center gap-4 text-sm">
                {c.isOriginal ? (
                  <span class="text-muted">One of one</span>
                ) : (
                  <div class="inline-flex items-center rounded-full border border-hairline">
                    <button
                      type="button"
                      class="grid size-11 place-items-center"
                      aria-label={`Decrease quantity of ${c.title}`}
                      onClick={() => update(setQty(cart, c.variantId, c.qty - 1))}
                    >
                      −
                    </button>
                    <span class="min-w-6 text-center tabular-nums" aria-live="polite">
                      {c.qty}
                    </span>
                    <button
                      type="button"
                      class="grid size-11 place-items-center"
                      aria-label={`Increase quantity of ${c.title}`}
                      disabled={c.qty >= Math.min(c.maxQty, 10)}
                      onClick={() => update(setQty(cart, c.variantId, c.qty + 1))}
                    >
                      +
                    </button>
                  </div>
                )}
                <button
                  type="button"
                  class="min-h-11 underline underline-offset-4 hover:text-accent"
                  onClick={() => update(removeItem(cart, c.variantId))}
                >
                  Remove<span class="sr-only"> {c.title}</span>
                </button>
              </div>
            </div>
          </li>
        ))}
      </ul>

      <aside
        class="h-fit rounded-image border border-hairline bg-surface p-6 lg:sticky lg:top-28"
        aria-labelledby="summary-title"
      >
        <h2 id="summary-title" class="text-2xl">
          Order summary
        </h2>
        <dl class="mt-5 grid grid-cols-[1fr_auto] gap-y-3">
          <dt class="text-muted">
            Subtotal ({itemCount(cart)} item{itemCount(cart) === 1 ? '' : 's'})
          </dt>
          <dd class="text-right tabular-nums">{formatINR(sub)}</dd>
          <dt class="text-muted">Shipping</dt>
          <dd class="text-right tabular-nums">{quote.free ? 'Free' : formatINR(quote.shippingPaise)}</dd>
          <dt class="border-t border-hairline pt-3 text-lg">Total</dt>
          <dd class="border-t border-hairline pt-3 text-right text-lg tabular-nums">{formatINR(total)}</dd>
        </dl>
        {quote.awayFromFreePaise !== null && quote.awayFromFreePaise > 0 && (
          <p class="mt-4 text-sm text-muted">
            Add {formatINR(quote.awayFromFreePaise)} more for free shipping.
          </p>
        )}
        <p class="mt-4 text-sm text-muted">Offers and discount codes are applied at checkout.</p>
        <a href="/checkout" class="btn btn-primary mt-6 w-full">
          Continue to checkout
        </a>
        <a
          href={whatsappHref}
          target="_blank"
          rel="noopener"
          class="mt-3 block text-center text-sm underline underline-offset-4 hover:text-accent"
        >
          Prefer to order on WhatsApp?
        </a>
      </aside>
    </div>
  );
}
