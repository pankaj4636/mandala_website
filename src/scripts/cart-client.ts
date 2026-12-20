/** Tiny shared cart runtime: header badge + add-to-cart buttons. No framework, loaded on every page. */
import { addItem, itemCount, loadCart, saveCart, type CartItem } from '@/lib/cart';

export const CART_EVENT = 'ma-cart-change';

function paintBadge(): void {
  const n = itemCount(loadCart());
  document.querySelectorAll<HTMLElement>('[data-cart-count]').forEach((el) => {
    el.textContent = String(n);
    el.classList.toggle('hidden', n === 0);
  });
  document
    .querySelector('a[href="/cart"]')
    ?.setAttribute('aria-label', n ? `Cart, ${n} item${n === 1 ? '' : 's'}` : 'Cart');
}

paintBadge();
window.addEventListener(CART_EVENT, paintBadge);
window.addEventListener('storage', paintBadge);

document.addEventListener('click', (e) => {
  const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-add-to-cart]');
  if (!btn || btn.disabled) return;
  try {
    const item = JSON.parse(btn.dataset['addToCart'] ?? '') as Omit<CartItem, 'qty'>;
    const before = loadCart();
    const after = addItem(before, item);
    saveCart(after);
    window.dispatchEvent(new Event(CART_EVENT));
    const atLimit = itemCount(after) === itemCount(before);
    // keep the original label across quick repeat clicks, or it would stay stuck on "Added ✓"
    const label = (btn.dataset['label'] ??= btn.textContent ?? '');
    btn.textContent = atLimit ? 'Already in your cart' : 'Added ✓';
    const status = document.getElementById('cart-status');
    if (status)
      status.textContent = atLimit
        ? `${item.title} is already in your cart.`
        : `${item.title} added to your cart.`;
    window.setTimeout(() => {
      btn.textContent = label;
    }, 1800);
  } catch {
    /* ignore malformed button data */
  }
});
