/**
 * Wishlist (FR-AC-05). Guests' hearts live in the browser as a list of artwork ids; at sign-in the
 * account page merges them with the saved list. Pure functions plus defensive storage access.
 */
export const WISHLIST_KEY = 'ma-wishlist-v1';
export const MAX_WISHLIST = 200;

export function parseWishlist(raw: string | null): string[] {
  if (!raw) return [];
  try {
    const data: unknown = JSON.parse(raw);
    if (!Array.isArray(data)) return [];
    const ids = data.filter((x): x is string => typeof x === 'string' && x.length > 0 && x.length <= 64);
    return [...new Set(ids)].slice(0, MAX_WISHLIST);
  } catch {
    return [];
  }
}

export function toggleId(list: readonly string[], id: string): string[] {
  return list.includes(id) ? list.filter((x) => x !== id) : [...list, id].slice(-MAX_WISHLIST);
}

/** Union, keeping the saved order first and de-duplicating. */
export const mergeWishlists = (saved: readonly string[], local: readonly string[]): string[] =>
  [...new Set([...saved, ...local])].slice(0, MAX_WISHLIST);

/** Ids in `local` that are not yet saved, i.e. what must be inserted at sign-in. */
export const toInsert = (saved: readonly string[], local: readonly string[]): string[] =>
  local.filter((id) => !saved.includes(id));

export function loadWishlist(storage: Pick<Storage, 'getItem'> | null = safe()): string[] {
  try {
    return parseWishlist(storage?.getItem(WISHLIST_KEY) ?? null);
  } catch {
    return [];
  }
}

export function saveWishlist(
  list: readonly string[],
  storage: Pick<Storage, 'setItem'> | null = safe(),
): void {
  try {
    storage?.setItem(WISHLIST_KEY, JSON.stringify(list));
  } catch {
    /* private mode: hearts just won't persist */
  }
}

function safe(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}
