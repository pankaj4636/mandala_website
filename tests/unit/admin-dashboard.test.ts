import { describe, expect, it } from 'vitest';
import { summarise, type DashOrder } from '@/lib/admin-dashboard';

const now = new Date('2026-11-28T10:00:00Z');
const o = (status: string, total: number, createdAt: string, items: DashOrder['items'] = []): DashOrder => ({
  status,
  totalPaise: total,
  createdAt,
  items,
});

describe('summarise', () => {
  it('counts revenue only for paid-or-later orders created this month (India time)', () => {
    const d = summarise(
      [
        o('paid', 100000, '2026-11-02T08:00:00Z'),
        o('delivered', 50000, '2026-11-20T08:00:00Z'),
        o('pending_payment', 70000, '2026-11-10T08:00:00Z'),
        o('cancelled', 90000, '2026-11-11T08:00:00Z'),
        o('paid', 30000, '2026-10-31T10:00:00Z'), // 31 Oct 15:30 IST: last month
        o('paid', 20000, '2026-10-31T19:00:00Z'), // 1 Nov 00:30 IST: this month
      ],
      now,
    );
    expect(d.revenuePaise).toBe(170000);
    expect(d.orderCount).toBe(3);
  });
  it('counts every order in byStatus', () => {
    const d = summarise(
      [
        o('paid', 1, '2026-11-02T00:00:00Z'),
        o('paid', 1, '2026-01-02T00:00:00Z'),
        o('cancelled', 1, '2026-11-02T00:00:00Z'),
      ],
      now,
    );
    expect(d.byStatus).toEqual({ paid: 2, cancelled: 1 });
  });
  it('ranks artworks by revenue, merging an original and its prints', () => {
    const d = summarise(
      [
        o('paid', 1, '2026-11-02T00:00:00Z', [
          { title: 'Lotus — Original', qty: 1, pricePaise: 2500000 },
          { title: 'Sun — A4 print', qty: 2, pricePaise: 180000 },
        ]),
        o('paid', 1, '2026-11-03T00:00:00Z', [{ title: 'Sun — A3 print', qty: 1, pricePaise: 300000 }]),
      ],
      now,
    );
    expect(d.top.map((t) => t.title)).toEqual(['Lotus', 'Sun']);
    expect(d.top[1]).toMatchObject({ units: 3 });
  });
});
