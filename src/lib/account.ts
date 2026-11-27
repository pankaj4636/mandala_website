/** Small pure helpers for the account area (FR-AC-01, FR-AC-03). */
import type { OrderStatus } from './order-state';

export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export const isEmail = (s: string): boolean => EMAIL_RE.test(s.trim()) && s.trim().length <= 254;

/** Strips spaces and dashes people type or paste; a valid code is exactly six digits. */
export const cleanOtp = (s: string): string => s.replace(/[\s-]/g, '');
export const isOtp = (s: string): boolean => /^[0-9]{6}$/.test(cleanOtp(s));

export const STATUS_LABEL: Record<OrderStatus, string> = {
  pending_payment: 'Awaiting payment',
  paid: 'Confirmed',
  packed: 'Packed',
  shipped: 'Shipped',
  delivered: 'Delivered',
  cancelled: 'Cancelled',
  refunded: 'Refunded',
};

/** Orders whose invoice can be downloaded. */
export const hasInvoice = (s: OrderStatus): boolean =>
  s === 'paid' || s === 'packed' || s === 'shipped' || s === 'delivered';

/** "buy again" applies to prints only: an original is one of one (FR-AC-03). */
export const canBuyAgain = (item: { isOriginal: boolean }): boolean => !item.isOriginal;

/** j***@gmail.com — shown while the code is being entered so a typo is easy to spot. */
export function maskEmail(email: string): string {
  const [user = '', domain = ''] = email.trim().split('@');
  return `${user.slice(0, 1)}${'*'.repeat(Math.max(user.length - 1, 2))}@${domain}`;
}
