/**
 * Browser cart (FR-CO-01..03). Pure reducers plus a thin localStorage wrapper. The cart holds
 * display data only; the server re-reads prices and stock from the database at checkout
 * (NFR-SC-02), so nothing here is trusted for money.
 */
import type { Paise } from './money';
import type { SizeBand } from './shipping';

export interface CartItem {
  variantId: string;
  artworkId: string;
  slug: string;
  title: string;
  variantLabel: string;
  imageUrl: string | null;
  pricePaise: Paise;
  isOriginal: boolean;
  sizeBand: SizeBand;
  seriesId: string | null;
  collectionIds: readonly string[];
  qty: number;
  /** stock when added; the server is the source of truth */
  maxQty: number;
}

export const MAX_QTY_PER_LINE = 10;
export const CART_KEY = 'ma-cart-v1';

const limitFor = (i: Pick<CartItem, 'isOriginal' | 'maxQty'>): number =>
  i.isOriginal ? 1 : Math.max(1, Math.min(i.maxQty, MAX_QTY_PER_LINE));

/** Adds one unit; an original is a single line of one, other variants stack up to their limit. */
export function addItem(cart: readonly CartItem[], item: Omit<CartItem, 'qty'>): CartItem[] {
  const existing = cart.find((c) => c.variantId === item.variantId);
  if (!existing) return [...cart, { ...item, qty: 1 }];
  return cart.map((c) =>
    c.variantId === item.variantId ? { ...c, qty: Math.min(c.qty + 1, limitFor(c)) } : c,
  );
}

export function setQty(cart: readonly CartItem[], variantId: string, qty: number): CartItem[] {
  if (!Number.isFinite(qty) || qty < 1) return removeItem(cart, variantId);
  return cart.map((c) =>
    c.variantId === variantId ? { ...c, qty: Math.min(Math.floor(qty), limitFor(c)) } : c,
  );
}

export const removeItem = (cart: readonly CartItem[], variantId: string): CartItem[] =>
  cart.filter((c) => c.variantId !== variantId);

export const itemCount = (cart: readonly CartItem[]): number => cart.reduce((n, c) => n + c.qty, 0);

export const cartSubtotal = (cart: readonly CartItem[]): Paise =>
  cart.reduce((s, c) => s + c.pricePaise * c.qty, 0);

/** Parses stored JSON defensively; anything malformed is dropped rather than trusted. */
export function parseCart(raw: string | null): CartItem[] {
  if (!raw) return [];
  try {
    const data: unknown = JSON.parse(raw);
    if (!Array.isArray(data)) return [];
    return data.filter(isCartItem);
  } catch {
    return [];
  }
}

function isCartItem(x: unknown): x is CartItem {
  if (typeof x !== 'object' || x === null) return false;
  const o = x as Record<string, unknown>;
  return (
    typeof o['variantId'] === 'string' &&
    typeof o['artworkId'] === 'string' &&
    typeof o['slug'] === 'string' &&
    typeof o['title'] === 'string' &&
    typeof o['variantLabel'] === 'string' &&
    Number.isInteger(o['pricePaise']) &&
    typeof o['isOriginal'] === 'boolean' &&
    (o['sizeBand'] === 'S' || o['sizeBand'] === 'M' || o['sizeBand'] === 'L') &&
    Number.isInteger(o['qty']) &&
    (o['qty'] as number) >= 1 &&
    Number.isInteger(o['maxQty']) &&
    Array.isArray(o['collectionIds'])
  );
}

export function loadCart(storage: Pick<Storage, 'getItem'> | null = safeStorage()): CartItem[] {
  try {
    return parseCart(storage?.getItem(CART_KEY) ?? null);
  } catch {
    return [];
  }
}

export function saveCart(
  cart: readonly CartItem[],
  storage: Pick<Storage, 'setItem'> | null = safeStorage(),
): void {
  try {
    storage?.setItem(CART_KEY, JSON.stringify(cart));
  } catch {
    /* private mode or quota: the cart just won't persist */
  }
}

function safeStorage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}
