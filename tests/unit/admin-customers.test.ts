import { describe, expect, it } from 'vitest';
import { customersCsv, filterCustomers, summarizeCustomers } from '@/lib/admin-customers';

const cust = (id: string, email: string, extra = {}) => ({
  id,
  email,
  name: null,
  phone: null,
  created_at: '2026-01-01T00:00:00Z',
  deleted_at: null,
  ...extra,
});

describe('summarizeCustomers', () => {
  const customers = [
    cust('1', 'Asha@x.in', { name: 'Asha' }),
    cust('2', 'b@x.in'),
    cust('3', 'gone@x.in', { deleted_at: '2026-02-01T00:00:00Z' }),
  ];
  const orders = [
    { email: 'asha@x.in', status: 'paid', total_paise: 100000, paid_at: '2026-03-01T00:00:00Z' },
    { email: 'asha@x.in', status: 'delivered', total_paise: 50000, paid_at: '2026-05-01T00:00:00Z' },
    { email: 'asha@x.in', status: 'cancelled', total_paise: 999999, paid_at: null },
    { email: 'asha@x.in', status: 'pending_payment', total_paise: 999999, paid_at: null },
  ];
  it('totals paid orders only, matching email case-insensitively, and hides deleted accounts', () => {
    const out = summarizeCustomers(customers, orders, []);
    expect(out.map((c) => c.id)).toEqual(['1', '2']);
    expect(out[0]).toMatchObject({ orders: 2, spentPaise: 150000, lastOrderAt: '2026-05-01T00:00:00Z' });
    expect(out[1]).toMatchObject({ orders: 0, spentPaise: 0, lastOrderAt: null });
  });
  it('reports email status with bounce and unsubscribe taking priority', () => {
    const s = (o = {}) => ({
      email: 'b@x.in',
      verified_at: '2026-01-01',
      unsubscribed_at: null,
      suppressed_reason: null,
      ...o,
    });
    const status = (o = {}) => summarizeCustomers([cust('2', 'b@x.in')], [], [s(o)])[0]?.emailStatus;
    expect(status()).toBe('subscribed');
    expect(status({ unsubscribed_at: '2026-02-01' })).toBe('unsubscribed');
    expect(status({ suppressed_reason: 'bounce', unsubscribed_at: '2026-02-01' })).toBe('bounced');
    expect(status({ verified_at: null })).toBe('not_subscribed');
    expect(summarizeCustomers([cust('2', 'b@x.in')], [], [])[0]?.emailStatus).toBe('not_subscribed');
  });
});

describe('filterCustomers and csv', () => {
  const list = summarizeCustomers(
    [
      cust('1', 'a@x.in', { name: 'Asha Rao', phone: '9876543210' }),
      cust('2', 'b@x.in', { name: '=HYPERLINK("x")' }),
    ],
    [],
    [],
  );
  it('searches name, email and phone', () => {
    expect(filterCustomers(list, 'rao')).toHaveLength(1);
    expect(filterCustomers(list, '98765')).toHaveLength(1);
    expect(filterCustomers(list, '')).toHaveLength(2);
  });
  it('neutralises spreadsheet formulas and quotes commas', () => {
    const csv = customersCsv(list);
    expect(csv.split('\n')[0]).toBe('Name,Email,Phone,Orders,Spent (INR),Last order,Email status');
    expect(csv).toContain(`"'=HYPERLINK(""x"")"`);
  });
});
