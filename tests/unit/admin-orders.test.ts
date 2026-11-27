import { describe, expect, it } from 'vitest';
import { csvCell, nextStatuses, ordersCsv, planStatusChange } from '@/lib/admin-orders';

const now = new Date('2026-11-28T10:00:00Z');

describe('planStatusChange', () => {
  it('ships only with courier and tracking, stamping the time and asking for the email', () => {
    expect(planStatusChange('packed', { to: 'shipped' }, now)).toMatchObject({ ok: false });
    expect(planStatusChange('packed', { to: 'shipped', courier: 'Delhivery' }, now)).toMatchObject({
      ok: false,
    });
    const r = planStatusChange('packed', { to: 'shipped', courier: ' Delhivery ', trackingNo: 'DL123' }, now);
    expect(r).toEqual({
      ok: true,
      sendShippedEmail: true,
      patch: { status: 'shipped', courier: 'Delhivery', tracking_no: 'DL123', shipped_at: now.toISOString() },
    });
  });
  it('refuses a hand-made paid status and impossible jumps', () => {
    expect(planStatusChange('pending_payment', { to: 'paid' }, now)).toMatchObject({ ok: false });
    expect(planStatusChange('paid', { to: 'delivered' }, now)).toMatchObject({ ok: false });
    expect(planStatusChange('cancelled', { to: 'packed' }, now)).toMatchObject({ ok: false });
    expect(planStatusChange('paid', { to: 'bogus' as never }, now)).toMatchObject({ ok: false });
  });
  it('stamps delivered, cancelled and refunded', () => {
    expect(planStatusChange('shipped', { to: 'delivered' }, now)).toMatchObject({
      ok: true,
      sendShippedEmail: false,
      patch: { delivered_at: now.toISOString() },
    });
    expect(planStatusChange('paid', { to: 'cancelled' }, now)).toMatchObject({
      patch: { cancelled_at: now.toISOString() },
    });
    expect(planStatusChange('delivered', { to: 'refunded' }, now)).toMatchObject({
      patch: { refunded_at: now.toISOString() },
    });
  });
});

describe('nextStatuses', () => {
  it('lists the allowed moves without paid', () => {
    expect(nextStatuses('paid')).toEqual(['packed', 'cancelled', 'refunded']);
    expect(nextStatuses('pending_payment')).toEqual(['cancelled']);
    expect(nextStatuses('refunded')).toEqual([]);
  });
});

describe('csv', () => {
  it('quotes commas, quotes and newlines, and defuses spreadsheet formulas', () => {
    expect(csvCell('a,b')).toBe('"a,b"');
    expect(csvCell('say "hi"')).toBe('"say ""hi"""');
    expect(csvCell('=HYPERLINK("x")')).toBe('"\'=HYPERLINK(""x"")"');
    expect(csvCell('+91 98765')).toBe("'+91 98765");
    expect(csvCell(-5)).toBe('-5');
    expect(csvCell(null)).toBe('');
  });
  it('writes a header and one row per order with rupee amounts', () => {
    const csv = ordersCsv([
      {
        number: 'MA-2026-0001',
        createdAt: '2026-11-28T10:00:00Z',
        status: 'paid',
        buyerName: 'Asha',
        email: 'a@x.in',
        phone: '9876543210',
        totalPaise: 123456,
        shippingPaise: 15000,
        discountPaise: 0,
        city: 'Pune',
        state: 'MH',
        courier: null,
        trackingNo: null,
      },
    ]);
    const [head, row] = csv.split('\r\n');
    expect(head).toContain('Total (INR)');
    expect(row).toBe('MA-2026-0001,2026-11-28,paid,Asha,a@x.in,9876543210,1234.56,150.00,0.00,Pune,MH,,');
  });
});
