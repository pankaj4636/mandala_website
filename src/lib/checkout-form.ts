/**
 * Checkout form validation (FR-CO-04, FR-CO-05). Shared by the browser (instant feedback) and the
 * server (the real check). Mirrors the database constraints so a bad value is caught early.
 */
export interface CheckoutInput {
  name: string;
  email: string;
  phone: string;
  line1: string;
  line2: string;
  city: string;
  state: string;
  pincode: string;
  giftNote: string;
}

export type CheckoutField = keyof CheckoutInput;
export type CheckoutErrors = Partial<Record<CheckoutField, string>>;

export const EMPTY_CHECKOUT: CheckoutInput = {
  name: '',
  email: '',
  phone: '',
  line1: '',
  line2: '',
  city: '',
  state: '',
  pincode: '',
  giftNote: '',
};

export const INDIAN_STATES = [
  'Andhra Pradesh',
  'Arunachal Pradesh',
  'Assam',
  'Bihar',
  'Chhattisgarh',
  'Goa',
  'Gujarat',
  'Haryana',
  'Himachal Pradesh',
  'Jharkhand',
  'Karnataka',
  'Kerala',
  'Madhya Pradesh',
  'Maharashtra',
  'Manipur',
  'Meghalaya',
  'Mizoram',
  'Nagaland',
  'Odisha',
  'Punjab',
  'Rajasthan',
  'Sikkim',
  'Tamil Nadu',
  'Telangana',
  'Tripura',
  'Uttar Pradesh',
  'Uttarakhand',
  'West Bengal',
  'Andaman and Nicobar Islands',
  'Chandigarh',
  'Dadra and Nagar Haveli and Daman and Diu',
  'Delhi',
  'Jammu and Kashmir',
  'Ladakh',
  'Lakshadweep',
  'Puducherry',
] as const;

/** Keeps digits and a leading +, drops spaces, dashes and brackets people type. */
export function normalisePhone(raw: string): string {
  const t = raw.trim();
  const digits = t.replace(/\D/g, '');
  return t.startsWith('+') ? `+${digits}` : digits;
}

/** Trims every field and normalises the phone; applied before validating or storing. */
export function cleanCheckout(i: Partial<CheckoutInput>): CheckoutInput {
  const g = (k: CheckoutField) => (typeof i[k] === 'string' ? (i[k] as string).trim() : '');
  return {
    name: g('name'),
    email: g('email').toLowerCase(),
    phone: normalisePhone(g('phone')),
    line1: g('line1'),
    line2: g('line2'),
    city: g('city'),
    state: g('state'),
    pincode: g('pincode').replace(/\s/g, ''),
    giftNote: g('giftNote'),
  };
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function validateCheckout(input: CheckoutInput): CheckoutErrors {
  const e: CheckoutErrors = {};
  if (input.name.length < 2) e.name = 'Please enter your full name.';
  if (!EMAIL.test(input.email) || input.email.length > 254)
    e.email = 'Enter a valid email so we can send your receipt.';
  if (!/^\+?[0-9]{10,15}$/.test(input.phone)) e.phone = 'Enter a phone number with 10 to 15 digits.';
  if (input.line1.length < 3) e.line1 = 'Enter your street address.';
  if (input.city.length < 2) e.city = 'Enter your city.';
  if (!(INDIAN_STATES as readonly string[]).includes(input.state)) e.state = 'Choose your state.';
  if (!/^[1-9][0-9]{5}$/.test(input.pincode)) e.pincode = 'Enter a 6-digit PIN code.';
  if (input.giftNote.length > 500) e.giftNote = 'Gift notes can be up to 500 characters.';
  return e;
}

export const isValid = (errors: CheckoutErrors): boolean => Object.keys(errors).length === 0;
