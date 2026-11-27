/** Paints and toggles every heart button on the page; state lives in localStorage (FR-AC-05). */
import { loadWishlist, saveWishlist, toggleId } from '@/lib/wishlist';

function paint(): void {
  const saved = new Set(loadWishlist());
  document.querySelectorAll<HTMLButtonElement>('[data-wish]').forEach((b) => {
    const on = saved.has(b.dataset['wish'] ?? '');
    b.setAttribute('aria-pressed', String(on));
    const title = b.dataset['title'] ?? 'this piece';
    b.setAttribute(
      'aria-label',
      on ? `Remove ${title} from your wishlist` : `Save ${title} to your wishlist`,
    );
  });
}

paint();
window.addEventListener('storage', paint);

document.addEventListener('click', (e) => {
  const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-wish]');
  if (!btn) return;
  const id = btn.dataset['wish'];
  if (!id) return;
  const next = toggleId(loadWishlist(), id);
  saveWishlist(next);
  paint();
  const status = document.getElementById('cart-status');
  if (status)
    status.textContent = next.includes(id)
      ? `${btn.dataset['title']} saved to your wishlist.`
      : `${btn.dataset['title']} removed from your wishlist.`;
});
