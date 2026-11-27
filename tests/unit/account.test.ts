import { describe, expect, it } from 'vitest';
import { canBuyAgain, cleanOtp, hasInvoice, isEmail, isOtp, maskEmail, STATUS_LABEL } from '@/lib/account';

describe('account helpers', () => {
  it('validates emails and six-digit codes, tolerating pasted spaces and dashes', () => {
    expect(isEmail(' a@b.in ')).toBe(true);
    expect(isEmail('a@b')).toBe(false);
    expect(cleanOtp('123 456')).toBe('123456');
    expect(isOtp('123-456')).toBe(true);
    expect(isOtp('12345')).toBe(false);
    expect(isOtp('12345a')).toBe(false);
  });
  it('knows which orders have an invoice and which items can be bought again', () => {
    expect(hasInvoice('paid')).toBe(true);
    expect(hasInvoice('pending_payment')).toBe(false);
    expect(hasInvoice('cancelled')).toBe(false);
    expect(canBuyAgain({ isOriginal: false })).toBe(true);
    expect(canBuyAgain({ isOriginal: true })).toBe(false);
  });
  it('labels every status and masks emails', () => {
    expect(Object.keys(STATUS_LABEL)).toHaveLength(7);
    expect(maskEmail('asha@gmail.com')).toBe('a***@gmail.com');
    expect(maskEmail('a@x.in')).toBe('a**@x.in');
  });
});
