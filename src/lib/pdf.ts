/**
 * PDF invoice and certificate of authenticity (FR-OR-05, FR-OR-06). pdf-lib is pure JS, so it runs on
 * Workers. Built-in Helvetica has no ₹ glyph, so amounts print as "Rs." in the PDF only.
 */
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from 'pdf-lib';
import { formatINR } from './money';
import type { OrderView } from './order-view';

export const pdfMoney = (paise: number): string => formatINR(paise).replace('₹', 'Rs. ');

/** Helvetica covers Latin-1 only; replace anything else so drawing text can never throw. */
export const safeText = (s: string): string => s.replace(/[^\x20-\x7E\u00A1-\u00FF]/g, '?');

interface Brand {
  siteName: string;
  artistName: string;
  contactEmail: string;
}

const INK = rgb(0.17, 0.15, 0.13);
const MUTED = rgb(0.42, 0.38, 0.35);
const GOLD = rgb(0.54, 0.42, 0.16);

function text(page: PDFPage, s: string, x: number, y: number, size: number, font: PDFFont, color = INK) {
  page.drawText(safeText(s), { x, y, size, font, color });
}

export async function invoicePdf(o: OrderView, brand: Brand, issuedAt: Date): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const page = doc.addPage([595, 842]); // A4
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  let y = 790;
  text(page, brand.siteName, 50, y, 20, bold, GOLD);
  text(page, 'INVOICE', 450, y, 14, bold);
  y -= 24;
  text(page, `Order ${o.number}`, 50, y, 11, font, MUTED);
  text(page, `Date: ${issuedAt.toISOString().slice(0, 10)}`, 450, y, 10, font, MUTED);
  y -= 40;
  text(page, 'Billed to', 50, y, 9, font, MUTED);
  y -= 14;
  text(page, o.buyerName, 50, y, 11, bold);
  y -= 14;
  text(page, o.email, 50, y, 10, font, MUTED);
  y -= 40;

  text(page, 'Item', 50, y, 9, bold, MUTED);
  text(page, 'Qty', 380, y, 9, bold, MUTED);
  text(page, 'Amount', 490, y, 9, bold, MUTED);
  y -= 8;
  page.drawLine({ start: { x: 50, y }, end: { x: 545, y }, thickness: 0.5, color: MUTED });
  y -= 18;
  for (const i of o.items) {
    text(page, i.title.slice(0, 60), 50, y, 10, font);
    text(page, String(i.qty), 385, y, 10, font);
    text(page, pdfMoney(i.pricePaise * i.qty), 470, y, 10, font);
    y -= 18;
  }
  y -= 6;
  page.drawLine({ start: { x: 50, y }, end: { x: 545, y }, thickness: 0.5, color: MUTED });
  y -= 20;
  const row = (label: string, value: string, strong = false) => {
    text(page, label, 330, y, strong ? 12 : 10, strong ? bold : font);
    text(page, value, 470, y, strong ? 12 : 10, strong ? bold : font);
    y -= strong ? 20 : 16;
  };
  row('Subtotal', pdfMoney(o.subtotalPaise));
  if (o.discountPaise > 0) row('Discount', `-${pdfMoney(o.discountPaise)}`);
  row('Shipping', o.shippingPaise === 0 ? 'Free' : pdfMoney(o.shippingPaise));
  row('Total paid', pdfMoney(o.totalPaise), true);
  text(page, `Questions? ${brand.contactEmail}`, 50, 60, 9, font, MUTED);
  doc.setTitle(`Invoice ${o.number}`);
  doc.setAuthor(brand.siteName);
  return doc.save();
}

export async function certificatePdf(
  args: { serial: string; title: string; buyerName: string; issuedAt: Date },
  brand: Brand,
): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const page = doc.addPage([595, 842]);
  const serif = await doc.embedFont(StandardFonts.TimesRoman);
  const serifBold = await doc.embedFont(StandardFonts.TimesRomanBold);
  const sans = await doc.embedFont(StandardFonts.Helvetica);
  page.drawRectangle({ x: 30, y: 30, width: 535, height: 782, borderColor: GOLD, borderWidth: 1.5 });
  page.drawRectangle({ x: 38, y: 38, width: 519, height: 766, borderColor: GOLD, borderWidth: 0.5 });
  const centre = (s: string, y: number, size: number, font: PDFFont, color = INK) => {
    const t = safeText(s);
    page.drawText(t, { x: (595 - font.widthOfTextAtSize(t, size)) / 2, y, size, font, color });
  };
  centre(brand.siteName, 700, 16, serif, GOLD);
  centre('Certificate of Authenticity', 640, 30, serifBold);
  centre('This certifies that the original artwork', 580, 12, serif, MUTED);
  centre(args.title, 540, 24, serifBold);
  centre(`was drawn by hand by ${brand.artistName}`, 500, 13, serif);
  centre(`and is one of one, sold to ${args.buyerName}.`, 478, 13, serif);
  centre(`Certificate no. ${args.serial}`, 400, 12, sans, MUTED);
  centre(`Issued ${args.issuedAt.toISOString().slice(0, 10)}`, 382, 10, sans, MUTED);
  page.drawLine({ start: { x: 200, y: 200 }, end: { x: 395, y: 200 }, thickness: 0.5, color: INK });
  centre(brand.artistName, 182, 11, serif);
  doc.setTitle(`Certificate ${args.serial}`);
  doc.setAuthor(brand.siteName);
  return doc.save();
}
