import { describe, expect, it, vi } from 'vitest';
import {
  buildPaymentLink,
  createPaymentLink,
  handleCommissionPayment,
  parsePaymentLinkPaid,
} from '@/lib/commission-payment';

const input = {
  ref: 'CM-0007',
  kind: 'advance' as const,
  amountPaise: 500000,
  name: 'Asha',
  email: 'a@x.in',
  phone: '9876543210',
  expireBy: 1900000000,
};
const event = (o: Record<string, unknown> = {}) => ({
  event: 'payment_link.paid',
  payload: {
    payment_link: { entity: { id: 'plink_1', reference_id: 'CM-0007-adv', amount_paid: 500000, ...o } },
  },
});

async function sign(body: string, secret: string) {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  return Array.from(
    new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(body))),
    (b) => b.toString(16).padStart(2, '0'),
  ).join('');
}

describe('buildPaymentLink', () => {
  it('encodes the ref and kind, adds the country code and keeps Razorpay from messaging the buyer', () => {
    expect(buildPaymentLink(input)).toMatchObject({
      amount: 500000,
      currency: 'INR',
      reference_id: 'CM-0007-adv',
      accept_partial: false,
      notify: { sms: false, email: false },
      customer: { contact: '+919876543210' },
    });
    expect(buildPaymentLink({ ...input, kind: 'balance', phone: '+14155550123' })).toMatchObject({
      reference_id: 'CM-0007-bal',
      customer: { contact: '+14155550123' },
    });
  });
  it('refuses amounts under ₹1', () => {
    expect(() => buildPaymentLink({ ...input, amountPaise: 50 })).toThrow();
  });
});

describe('createPaymentLink', () => {
  it('returns the id and short url', async () => {
    const f = vi.fn(async () => Response.json({ id: 'plink_1', short_url: 'https://rzp.io/i/x' }));
    expect(await createPaymentLink('k', 's', {}, f as unknown as typeof fetch)).toEqual({
      id: 'plink_1',
      shortUrl: 'https://rzp.io/i/x',
    });
  });
  it('throws on an error response or an incomplete answer', async () => {
    await expect(
      createPaymentLink('k', 's', {}, (async () => new Response('', { status: 400 })) as typeof fetch),
    ).rejects.toThrow('400');
    await expect(
      createPaymentLink('k', 's', {}, (async () => Response.json({})) as typeof fetch),
    ).rejects.toThrow();
  });
});

describe('parsePaymentLinkPaid', () => {
  it('reads our references only', () => {
    expect(parsePaymentLinkPaid(event())).toEqual({
      ref: 'CM-0007',
      kind: 'advance',
      linkId: 'plink_1',
      amountPaise: 500000,
    });
    expect(parsePaymentLinkPaid(event({ reference_id: 'OTHER-1' }))).toBeNull();
    expect(parsePaymentLinkPaid({ event: 'payment.captured' })).toBeNull();
    expect(parsePaymentLinkPaid(null)).toBeNull();
  });
});

describe('handleCommissionPayment', () => {
  const repo = () => ({ markAdvancePaid: vi.fn(async () => true) });
  it('marks the advance paid on a correctly signed event', async () => {
    const raw = JSON.stringify(event());
    const r = repo();
    expect(await handleCommissionPayment(raw, await sign(raw, 'sec'), 'sec', r)).toEqual({
      status: 200,
      body: 'ok',
    });
    expect(r.markAdvancePaid).toHaveBeenCalledWith('CM-0007', 'plink_1');
  });
  it('rejects a bad signature without touching the request', async () => {
    const raw = JSON.stringify(event());
    const r = repo();
    expect(await handleCommissionPayment(raw, 'bad', 'sec', r)).toMatchObject({ status: 401 });
    expect(r.markAdvancePaid).not.toHaveBeenCalled();
  });
  it('a balance payment changes no status, and other events fall through', async () => {
    const raw = JSON.stringify(event({ reference_id: 'CM-0007-bal' }));
    const r = repo();
    expect(await handleCommissionPayment(raw, await sign(raw, 'sec'), 'sec', r)).toMatchObject({
      status: 200,
    });
    expect(r.markAdvancePaid).not.toHaveBeenCalled();
    expect(await handleCommissionPayment('{"event":"payment.captured"}', null, 'sec', r)).toBeNull();
    expect(await handleCommissionPayment('not json', null, 'sec', r)).toBeNull();
  });
});
