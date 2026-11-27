import { PDFDocument } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import type { OrderView } from '@/lib/order-view';
import { certificatePdf, invoicePdf, pdfMoney, safeText } from '@/lib/pdf';

const brand = { siteName: 'Mandala Art', artistName: 'Meera', contactEmail: 'hi@x.in' };
const o: OrderView = {
  id: 'i',
  number: 'MA-2026-0001',
  status: 'paid',
  buyerName: 'Åsha நா',
  email: 'a@b.in',
  totalPaise: 375000,
  subtotalPaise: 380000,
  shippingPaise: 0,
  discountPaise: 5000,
  razorpayOrderId: 'r',
  courier: null,
  trackingNo: null,
  items: [{ title: 'Lotus — A4 print ✿', qty: 2, pricePaise: 190000, coaSerial: null }],
};

describe('pdf helpers', () => {
  it('prints rupees as Rs. and strips unsupported glyphs', () => {
    expect(pdfMoney(375000)).toBe('Rs. 3,750');
    expect(safeText('Lotus ✿ நா Å')).toBe('Lotus ? ?? Å');
  });
});

describe('invoicePdf', () => {
  it('produces a one-page A4 PDF even with non-Latin names', async () => {
    const bytes = await invoicePdf(o, brand, new Date('2026-11-28T00:00:00Z'));
    expect(new TextDecoder().decode(bytes.slice(0, 5))).toBe('%PDF-');
    const doc = await PDFDocument.load(bytes);
    expect(doc.getPageCount()).toBe(1);
    expect(doc.getTitle()).toBe('Invoice MA-2026-0001');
    expect(doc.getPage(0).getSize()).toEqual({ width: 595, height: 842 });
  });
});

describe('certificatePdf', () => {
  it('produces a titled one-page certificate', async () => {
    const bytes = await certificatePdf(
      {
        serial: 'COA-2026-AB12CD34',
        title: 'Sun Within',
        buyerName: 'Asha',
        issuedAt: new Date('2026-11-28'),
      },
      brand,
    );
    const doc = await PDFDocument.load(bytes);
    expect(doc.getPageCount()).toBe(1);
    expect(doc.getTitle()).toBe('Certificate COA-2026-AB12CD34');
  });
});
