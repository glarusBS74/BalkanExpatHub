// Изчисления за ДДС прага (чл. 96 ЗДДС) — помощни, подлежат на счетоводна проверка.
// Чиста логика без зависимости: ползва се от сървъра, UI и unit тестовете.
//
// Брои се оборот = записи с entry_type 'income' И status 'confirmed', по
// tax_event_date (дата на данъчното събитие). Чернови, отхвърлени, разходи и
// документи без приход НЕ се броят.
//
// Периоди (включително двата края, дати в часовата зона Europe/Sofia):
//   * календарна година: 01.01 на текущата година … днес
//   * последни 12 месеца: (днес − 12 месеца + 1 ден) … днес
//     напр. днес 01.12.2026 → 02.12.2025 … 01.12.2026
//     (при 29.02 се взима последният ден на месеца, както в PostgreSQL)

export const EUR_BGN_FIXED_RATE = 1.95583;
export const DEFAULT_THRESHOLD_EUR = 51130;
export const DEFAULT_THRESHOLD_BGN = 100000;
export const ALERT_STEPS = [70, 85, 95] as const;
export const RUN_RATE_DAYS = 90;

export type ISODate = string; // YYYY-MM-DD

export type VatLevel = 'ok' | 'notice' | 'warning' | 'critical' | 'exceeded';

export interface VatEntry {
  id: string;
  entry_type: string;
  status: string;
  tax_event_date: ISODate | null;
  amount_eur: number | string | null;
  amount_bgn: number | string | null;
}

export interface Window {
  from: ISODate;
  to: ISODate;
}

export interface PeriodResult extends Window {
  count: number;
  totalEur: number;
  totalBgn: number;
  pctEur: number;
  pctBgn: number;
  /** По-високият от двата процента (по-ранно предупреждение). */
  pct: number;
  level: VatLevel;
  remainingEur: number;
  remainingBgn: number;
  /** Прогнозна дата на достигане на прага при текущото темпо (или null). */
  projectedCrossingDate: ISODate | null;
  /** Само за календарната година: прогнозен оборот към 31.12. */
  projectedYearEndEur: number | null;
}

export interface VatTracking {
  asOf: ISODate;
  thresholdEur: number;
  thresholdBgn: number;
  rate: number;
  calendarYear: PeriodResult;
  rolling12m: PeriodResult;
  /** Среден дневен оборот в EUR за последните RUN_RATE_DAYS дни. */
  dailyRunRateEur: number;
  /** Най-сериозното от двете нива. */
  overallLevel: VatLevel;
}

// ---------------------------------------------------------------------------
// Дати (всичко в UTC, за да няма изместване от часови зони/лятно часово време)
// ---------------------------------------------------------------------------
const DAY_MS = 86_400_000;

function toUtc(iso: ISODate): number {
  const [y, m, d] = iso.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
}

function fromUtc(ms: number): ISODate {
  return new Date(ms).toISOString().slice(0, 10);
}

export function addDays(iso: ISODate, days: number): ISODate {
  return fromUtc(toUtc(iso) + days * DAY_MS);
}

export function daysBetween(from: ISODate, to: ISODate): number {
  return Math.round((toUtc(to) - toUtc(from)) / DAY_MS);
}

/** Като PostgreSQL `date - interval 'N months'`: денят се ограничава до края на месеца. */
export function subtractMonths(iso: ISODate, months: number): ISODate {
  const [y, m, d] = iso.split('-').map(Number);
  const total = y * 12 + (m - 1) - months;
  const ny = Math.floor(total / 12);
  const nm = total % 12;
  const lastDay = new Date(Date.UTC(ny, nm + 1, 0)).getUTCDate();
  return fromUtc(Date.UTC(ny, nm, Math.min(d, lastDay)));
}

/** Днешната дата в България (Europe/Sofia). */
export function todayInSofia(now: Date = new Date()): ISODate {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Sofia' }).format(now);
}

export function vatWindows(asOf: ISODate): { calendarYear: Window; rolling12m: Window } {
  return {
    calendarYear: { from: `${asOf.slice(0, 4)}-01-01`, to: asOf },
    rolling12m: { from: addDays(subtractMonths(asOf, 12), 1), to: asOf },
  };
}

// ---------------------------------------------------------------------------
// Суми и нива
// ---------------------------------------------------------------------------
const cents = (v: number | string | null | undefined): number => {
  const n = typeof v === 'string' ? Number(v) : v ?? 0;
  return Number.isFinite(n) ? Math.round((n as number) * 100) : 0;
};
const round2 = (n: number) => Math.round(n * 100) / 100;
const floor2 = (n: number) => Math.floor(n * 100 + 1e-9) / 100;

export function isCountable(e: VatEntry): boolean {
  return e.entry_type === 'income' && e.status === 'confirmed' && !!e.tax_event_date;
}

export function inWindow(date: ISODate | null, w: Window): boolean {
  return !!date && date >= w.from && date <= w.to;
}

export function levelFor(pct: number): VatLevel {
  if (pct >= 100) return 'exceeded';
  if (pct >= ALERT_STEPS[2]) return 'critical';
  if (pct >= ALERT_STEPS[1]) return 'warning';
  if (pct >= ALERT_STEPS[0]) return 'notice';
  return 'ok';
}

const LEVEL_ORDER: VatLevel[] = ['ok', 'notice', 'warning', 'critical', 'exceeded'];
export const maxLevel = (a: VatLevel, b: VatLevel): VatLevel =>
  LEVEL_ORDER.indexOf(a) >= LEVEL_ORDER.indexOf(b) ? a : b;

export function eurToBgn(eur: number, rate = EUR_BGN_FIXED_RATE): number {
  return round2(eur * rate);
}
export function bgnToEur(bgn: number, rate = EUR_BGN_FIXED_RATE): number {
  return round2(bgn / rate);
}

function sumPeriod(entries: VatEntry[], w: Window) {
  let eur = 0;
  let bgn = 0;
  let count = 0;
  for (const e of entries) {
    if (!isCountable(e) || !inWindow(e.tax_event_date, w)) continue;
    eur += cents(e.amount_eur);
    bgn += cents(e.amount_bgn);
    count++;
  }
  return { totalEur: eur / 100, totalBgn: bgn / 100, count };
}

export function computeVatTracking(input: {
  entries: VatEntry[];
  asOf: ISODate;
  thresholdEur?: number;
  thresholdBgn?: number;
  rate?: number;
}): VatTracking {
  const thresholdEur = input.thresholdEur ?? DEFAULT_THRESHOLD_EUR;
  const thresholdBgn = input.thresholdBgn ?? DEFAULT_THRESHOLD_BGN;
  const rate = input.rate ?? EUR_BGN_FIXED_RATE;
  const { asOf, entries } = input;
  const windows = vatWindows(asOf);

  // Темпо: среден дневен оборот за последните 90 дни (вкл. днес).
  const runRateWindow: Window = { from: addDays(asOf, -(RUN_RATE_DAYS - 1)), to: asOf };
  const dailyRunRateEur = sumPeriod(entries, runRateWindow).totalEur / RUN_RATE_DAYS;

  const build = (w: Window, kind: 'calendar' | 'rolling'): PeriodResult => {
    const { totalEur, totalBgn, count } = sumPeriod(entries, w);
    // Нивото се определя от НЕзакръглените проценти; за показване се закръгля
    // надолу, за да не се покаже 100 %, преди прагът реално да е достигнат.
    const rawPctEur = (totalEur / thresholdEur) * 100;
    const rawPctBgn = (totalBgn / thresholdBgn) * 100;
    const rawPct = Math.max(rawPctEur, rawPctBgn);
    const pctEur = floor2(rawPctEur);
    const pctBgn = floor2(rawPctBgn);
    const pct = floor2(rawPct);
    const remainingEur = Math.max(0, round2(thresholdEur - totalEur));
    const remainingBgn = Math.max(0, round2(thresholdBgn - totalBgn));

    let projectedCrossingDate: ISODate | null = null;
    if (rawPct < 100 && dailyRunRateEur > 0) {
      const crossing = addDays(asOf, Math.ceil(remainingEur / dailyRunRateEur));
      // Годината: само ако е преди 31.12. 12 месеца: в рамките на една година напред
      // (приблизително — не отчита отпадането на стари приходи от прозореца).
      const limit = kind === 'calendar' ? `${asOf.slice(0, 4)}-12-31` : addDays(asOf, 365);
      projectedCrossingDate = crossing <= limit ? crossing : null;
    }

    const projectedYearEndEur =
      kind === 'calendar'
        ? round2(totalEur + dailyRunRateEur * daysBetween(asOf, `${asOf.slice(0, 4)}-12-31`))
        : null;

    return {
      ...w,
      count,
      totalEur,
      totalBgn,
      pctEur,
      pctBgn,
      pct,
      level: levelFor(rawPct),
      remainingEur,
      remainingBgn,
      projectedCrossingDate,
      projectedYearEndEur,
    };
  };

  const calendarYear = build(windows.calendarYear, 'calendar');
  const rolling12m = build(windows.rolling12m, 'rolling');

  return {
    asOf,
    thresholdEur,
    thresholdBgn,
    rate,
    calendarYear,
    rolling12m,
    dailyRunRateEur: round2(dailyRunRateEur),
    overallLevel: maxLevel(calendarYear.level, rolling12m.level),
  };
}

// ---------------------------------------------------------------------------
// Форматиране
// ---------------------------------------------------------------------------
export function formatMoney(value: number, currency: 'EUR' | 'BGN'): string {
  return new Intl.NumberFormat('bg-BG', {
    style: 'currency',
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);
}

export function formatDate(iso: ISODate | null): string {
  if (!iso) return '—';
  const [y, m, d] = iso.split('-');
  return `${d}.${m}.${y}`;
}
