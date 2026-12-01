import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  computeVatTracking,
  levelFor,
  subtractMonths,
  todayInSofia,
  vatWindows,
  type VatEntry,
} from '../src/lib/vat.ts';

let n = 0;
const income = (date: string, eur: number, extra: Partial<VatEntry> = {}): VatEntry => ({
  id: String(++n),
  entry_type: 'income',
  status: 'confirmed',
  tax_event_date: date,
  amount_eur: eur,
  amount_bgn: Math.round(eur * 1.95583 * 100) / 100,
  ...extra,
});

test('windows: calendar year and rolling 12 months (inclusive)', () => {
  assert.deepEqual(vatWindows('2026-12-01'), {
    calendarYear: { from: '2026-01-01', to: '2026-12-01' },
    rolling12m: { from: '2025-12-02', to: '2026-12-01' },
  });
});

test('leap day clamps like PostgreSQL', () => {
  assert.equal(subtractMonths('2028-02-29', 12), '2027-02-28');
  assert.equal(vatWindows('2028-02-29').rolling12m.from, '2027-03-01');
  assert.equal(subtractMonths('2026-03-31', 1), '2026-02-28');
});

test('only confirmed income in the window is counted, boundaries inclusive', () => {
  const t = computeVatTracking({
    asOf: '2026-12-01',
    entries: [
      income('2026-01-01', 1000), //  year ✓, rolling ✓
      income('2025-12-02', 2000), //  year ✗, rolling ✓ (first day)
      income('2025-12-01', 4000), //  year ✗, rolling ✗ (one day too old)
      income('2026-12-01', 8000), //  year ✓, rolling ✓ (today)
      income('2026-12-02', 16000), // future → ✗
      income('2026-05-05', 500, { status: 'ai_draft' }),
      income('2026-05-05', 500, { status: 'rejected' }),
      income('2026-05-05', 500, { entry_type: 'expense' }),
      income('2026-05-05', 500, { entry_type: 'document' }),
      income('2026-05-05', 500, { tax_event_date: null }),
    ],
  });
  assert.equal(t.calendarYear.totalEur, 9000);
  assert.equal(t.calendarYear.count, 2);
  assert.equal(t.rolling12m.totalEur, 11000);
  assert.equal(t.rolling12m.count, 3);
});

test('BGN and EUR totals and percentages are both reported', () => {
  const t = computeVatTracking({ asOf: '2026-12-01', entries: [income('2026-06-01', 25565)] });
  assert.equal(t.calendarYear.totalEur, 25565);
  assert.equal(t.calendarYear.totalBgn, 50000.79);
  assert.equal(t.calendarYear.pctEur, 50);
  assert.equal(t.calendarYear.pctBgn, 50);
  assert.equal(t.calendarYear.remainingEur, 25565);
});

test('the higher of the two percentages drives the level (earlier warning)', () => {
  // 51 130 EUR × 1.95583 = 100 001.59 BGN → BGN threshold crossed first
  const t = computeVatTracking({ asOf: '2026-12-01', entries: [income('2026-06-01', 51129.5)] });
  assert.equal(t.calendarYear.pctEur, 99.99); // 99.999 % — не се закръгля до 100
  assert.ok(t.calendarYear.pctBgn >= 100);
  assert.equal(t.calendarYear.level, 'exceeded');
});

test('just below both thresholds is critical, never shown as 100 %', () => {
  const t = computeVatTracking({
    asOf: '2026-12-01',
    entries: [income('2026-06-01', 51129.9, { amount_bgn: 99999.99 })],
  });
  assert.equal(t.calendarYear.level, 'critical');
  assert.equal(t.calendarYear.pct, 99.99);
});

test('alert levels at 70 / 85 / 95 / 100 %', () => {
  assert.equal(levelFor(69.99), 'ok');
  assert.equal(levelFor(70), 'notice');
  assert.equal(levelFor(85), 'warning');
  assert.equal(levelFor(95), 'critical');
  assert.equal(levelFor(100), 'exceeded');
});

test('rolling can warn while calendar year is fine (income late last year)', () => {
  const t = computeVatTracking({
    asOf: '2026-02-15',
    entries: [income('2025-12-20', 40000), income('2026-01-10', 5000)],
  });
  assert.equal(t.calendarYear.level, 'ok');
  assert.equal(t.rolling12m.level, 'warning'); // 45 000 / 51 130 = 88 %
  assert.equal(t.overallLevel, 'warning');
});

test('forecast uses the 90-day run rate', () => {
  // 9 000 EUR in the last 90 days → 100 EUR/day
  const t = computeVatTracking({
    asOf: '2026-06-30',
    entries: [income('2026-04-15', 9000), income('2026-01-10', 30000)],
  });
  assert.equal(t.dailyRunRateEur, 100);
  // year: 39 000 → remaining 12 130 / 100 = 122 days → 2026-10-30
  assert.equal(t.calendarYear.projectedCrossingDate, '2026-10-30');
  // 39 000 + 100 × 184 days left = 57 400
  assert.equal(t.calendarYear.projectedYearEndEur, 57400);
});

test('no forecast when there is no recent income or when already exceeded', () => {
  const quiet = computeVatTracking({ asOf: '2026-12-01', entries: [income('2026-01-10', 1000)] });
  assert.equal(quiet.calendarYear.projectedCrossingDate, null);
  const over = computeVatTracking({ asOf: '2026-12-01', entries: [income('2026-11-10', 60000)] });
  assert.equal(over.calendarYear.projectedCrossingDate, null);
  assert.equal(over.calendarYear.remainingEur, 0);
});

test('Sofia date differs from UTC around midnight', () => {
  // 31.12.2026 23:30 UTC = 01.01.2027 01:30 в София
  assert.equal(todayInSofia(new Date('2026-12-31T23:30:00Z')), '2027-01-01');
});
