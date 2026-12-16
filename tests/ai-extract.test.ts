import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  ExtractedDocumentSchema,
  buildUserPrompt,
  clampConfidence,
  detectMediaType,
  needsCurrencyConversion,
  normalizeCurrency,
  toDraftFields,
  type ExtractedDocument,
} from '../src/lib/ai-extract.ts';

const base: ExtractedDocument = {
  document_kind: 'invoice',
  direction: 'income',
  counterparty_name: '  Acme Ltd  ',
  counterparty_id: 'DE123456789',
  document_number: '0000123',
  issue_date: '2026-11-15',
  tax_event_date: null,
  total_amount: 2500.004,
  currency: 'eur',
  vat_amount: null,
  vat_rate_percent: null,
  description: 'Уеб разработка',
  suggested_category: 'Приходи от услуги',
  suggested_account: '703 Приходи от продажби на услуги',
  vat_comment: 'Без ДДС — доставка на услуга към ЕС.',
  confidence: 0.93,
  warnings: [],
};

test('income invoice in EUR → income draft, tax date falls back to issue date', () => {
  const f = toDraftFields(base);
  assert.equal(f.entry_type, 'income');
  assert.equal(f.original_currency, 'EUR');
  assert.equal(f.amount_original, 2500);
  assert.equal(f.amount_eur, 2500);
  assert.equal(f.amount_bgn, null); // изчислява се в базата
  assert.equal(f.tax_event_date, '2026-11-15');
  assert.equal(f.counterparty_name, 'Acme Ltd');
  assert.equal(f.counterparty_eik, 'DE123456789');
});

test('expense receipt in лв. → expense with BGN amount', () => {
  const f = toDraftFields({ ...base, direction: 'expense', currency: 'лв.', total_amount: 49.9 });
  assert.equal(f.entry_type, 'expense');
  assert.equal(f.original_currency, 'BGN');
  assert.equal(f.amount_bgn, 49.9);
  assert.equal(f.amount_eur, null);
});

test('unknown direction → document; foreign currency needs manual conversion', () => {
  const f = toDraftFields({ ...base, direction: 'unknown', currency: 'USD', total_amount: 100 });
  assert.equal(f.entry_type, 'document');
  assert.equal(f.original_currency, 'USD');
  assert.equal(f.amount_eur, null);
  assert.equal(f.amount_bgn, null);
  assert.equal(needsCurrencyConversion(f), true);
});

test('invalid dates and amounts become null (never invented)', () => {
  const f = toDraftFields({ ...base, issue_date: '15.11.2026', tax_event_date: '2026-02-30', total_amount: null });
  assert.equal(f.issue_date, null);
  assert.equal(f.tax_event_date, null);
  assert.equal(f.amount_original, null);
});

test('credit note keeps negative amount', () => {
  assert.equal(toDraftFields({ ...base, document_kind: 'credit_note', total_amount: -300 }).amount_eur, -300);
});

test('currency normalisation', () => {
  assert.equal(normalizeCurrency('€'), 'EUR');
  assert.equal(normalizeCurrency('ЛВ'), 'BGN');
  assert.equal(normalizeCurrency(null), 'EUR');
  assert.equal(normalizeCurrency('gbp'), 'GBP');
});

test('confidence is clamped to 0..1', () => {
  assert.equal(clampConfidence(1.7), 1);
  assert.equal(clampConfidence(-0.2), 0);
  assert.equal(clampConfidence(0.91234), 0.912);
});

test('file type detected by content, not extension', () => {
  assert.equal(detectMediaType(new TextEncoder().encode('%PDF-1.7 ...')), 'application/pdf');
  assert.equal(detectMediaType(new Uint8Array([0xff, 0xd8, 0xff, 0xe0])), 'image/jpeg');
  assert.equal(detectMediaType(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])), 'image/png');
  assert.equal(detectMediaType(new TextEncoder().encode('RIFF\0\0\0\0WEBPVP8 ')), 'image/webp');
  assert.equal(detectMediaType(new TextEncoder().encode('<html>')), null);
});

test('schema rejects malformed model output', () => {
  assert.equal(ExtractedDocumentSchema.safeParse(base).success, true);
  assert.equal(ExtractedDocumentSchema.safeParse({ ...base, direction: 'sideways' }).success, false);
});

test('user prompt contains org data and optional note', () => {
  const p = buildUserPrompt({ name: 'Expat EOOD', eik: '123456789' }, 'мой разход');
  assert.match(p, /Expat EOOD, ЕИК 123456789/);
  assert.match(p, /мой разход/);
  assert.doesNotMatch(buildUserPrompt({ name: 'X' }, null), /Бележка/);
});
