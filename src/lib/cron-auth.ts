/** Bearer-token check for scheduled endpoints, compared in constant time. An unset secret denies everything. */
import { safeEqual } from './razorpay';

export function isCronAuthorised(authorization: string | null, secret: string | undefined): boolean {
  if (!secret || secret.length < 16 || !authorization) return false;
  const m = /^Bearer (.+)$/.exec(authorization);
  return m?.[1] !== undefined && safeEqual(m[1], secret);
}
