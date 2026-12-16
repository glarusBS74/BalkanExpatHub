import { test } from 'node:test';
import assert from 'node:assert/strict';
import { inspectPdf } from '../src/lib/pdf.server.ts';
import { MAX_PDF_PAGES, choosePdfInput } from '../src/lib/ai-extract.ts';

// Минимален валиден PDF (Helvetica, по една страница на всеки елемент от pages).
function makePdf(pages: string[][]): Uint8Array {
  const objs: string[] = ['<< /Type /Catalog /Pages 2 0 R >>', ''];
  const kids: string[] = [];
  const fontId = 3;
  objs.push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
  for (const lines of pages) {
    const content = 'BT /F1 12 Tf 50 750 Td 14 TL ' + lines.map((l) => `(${l}) '`).join(' ') + ' ET';
    objs.push(`<< /Length ${content.length} >>\nstream\n${content}\nendstream`);
    const contentId = objs.length;
    objs.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents ${contentId} 0 R /Resources << /Font << /F1 ${fontId} 0 R >> >> >>`);
    kids.push(`${objs.length} 0 R`);
  }
  objs[1] = `<< /Type /Pages /Kids [${kids.join(' ')}] /Count ${kids.length} >>`;
  let out = '%PDF-1.4\n';
  const offsets: number[] = [];
  objs.forEach((o, i) => {
    offsets.push(out.length);
    out += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const xref = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('');
  out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return new TextEncoder().encode(out);
}

const invoiceLines = [
  'INVOICE No 0000000123',
  'Supplier: Expat Design EOOD, EIK 123456789, Sofia, Bulgaria',
  'Customer: Acme Ltd, VAT DE123456789, Berlin, Germany',
  'Date of issue: 2026-11-15  Tax event date: 2026-11-15',
  'Web development services, November 2026',
  'Total amount due: 2500.00 EUR  Not VAT registered',
];

test('text PDF: pages and text layer are read', async () => {
  const info = await inspectPdf(makePdf([invoiceLines]));
  assert.equal(info.pages, 1);
  assert.match(info.text ?? '', /0000000123/);
  assert.match(info.text ?? '', /2500\.00 EUR/);
  assert.equal(choosePdfInput(info.pages, info.text), 'text');
});

test('PDF with almost no text (scan) is sent as PDF', async () => {
  const info = await inspectPdf(makePdf([['Scan']]));
  assert.equal(choosePdfInput(info.pages, info.text), 'pdf');
});

test('too many pages is rejected before calling AI', async () => {
  const info = await inspectPdf(makePdf(Array.from({ length: MAX_PDF_PAGES + 1 }, () => invoiceLines)));
  assert.equal(info.pages, MAX_PDF_PAGES + 1);
  assert.equal(choosePdfInput(info.pages, info.text), 'too_many_pages');
});

test('broken PDF is unreadable', async () => {
  const info = await inspectPdf(new TextEncoder().encode('%PDF-1.4 garbage'));
  assert.equal(info.pages, 0);
  assert.equal(choosePdfInput(info.pages, info.text), 'unreadable');
});
