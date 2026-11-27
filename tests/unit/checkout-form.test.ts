import { describe, expect, it } from 'vitest';
import {
  cleanCheckout,
  isValid,
  normalisePhone,
  validateCheckout,
  type CheckoutInput,
} from '@/lib/checkout-form';

const good: CheckoutInput = {
  name: 'Asha Rao',
  email: 'asha@example.com',
  phone: '9876543210',
  line1: '12 MG Road',
  line2: '',
  city: 'Pune',
  state: 'Maharashtra',
  pincode: '411001',
  giftNote: '',
};

describe('normalisePhone', () => {
  it('strips formatting and keeps a leading plus', () => {
    expect(normalisePhone(' +91 98765-43210 ')).toBe('+919876543210');
    expect(normalisePhone('(98765) 43210')).toBe('9876543210');
  });
});

describe('cleanCheckout', () => {
  it('trims, lowercases email, cleans phone and pincode, tolerates missing fields', () => {
    const c = cleanCheckout({
      name: '  Asha ',
      email: ' ASHA@Example.com',
      phone: '98765 43210',
      pincode: '411 001',
    });
    expect(c).toMatchObject({
      name: 'Asha',
      email: 'asha@example.com',
      phone: '9876543210',
      pincode: '411001',
      line1: '',
    });
  });
});

describe('validateCheckout', () => {
  it('accepts a complete address', () => expect(isValid(validateCheckout(good))).toBe(true));
  it('reports each bad field', () => {
    const e = validateCheckout({
      ...good,
      name: 'A',
      email: 'nope',
      phone: '123',
      line1: 'x',
      city: '',
      state: 'Atlantis',
      pincode: '011001',
      giftNote: 'x'.repeat(501),
    });
    expect(Object.keys(e).sort()).toEqual([
      'city',
      'email',
      'giftNote',
      'line1',
      'name',
      'phone',
      'pincode',
      'state',
    ]);
  });
  it('rejects pincodes that start with 0 or have 5 digits', () => {
    expect(validateCheckout({ ...good, pincode: '41100' }).pincode).toBeDefined();
    expect(validateCheckout({ ...good, pincode: '011001' }).pincode).toBeDefined();
  });
  it('accepts an international-style phone with plus', () =>
    expect(validateCheckout({ ...good, phone: '+919876543210' }).phone).toBeUndefined());
});
