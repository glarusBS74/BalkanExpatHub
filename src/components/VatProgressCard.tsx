import { ALERT_STEPS, type PeriodResult, type VatLevel } from '@/lib/vat';
import { getI18n } from '@/i18n/server';
import { fmt, formatDate, formatMoney, formatNumber, plural } from '@/i18n/format';

export const LEVEL_STYLE: Record<VatLevel, { bar: string; badge: string }> = {
  ok: { bar: 'bg-teal-600', badge: 'bg-teal-50 text-teal-800' },
  notice: { bar: 'bg-yellow-500', badge: 'bg-yellow-50 text-yellow-800' },
  warning: { bar: 'bg-orange-500', badge: 'bg-orange-50 text-orange-800' },
  critical: { bar: 'bg-red-600', badge: 'bg-red-50 text-red-800' },
  exceeded: { bar: 'bg-red-800', badge: 'bg-red-100 text-red-900' },
};

export async function VatProgressCard({
  title,
  period,
  thresholdEur,
  thresholdBgn,
  testId,
}: {
  title: string;
  period: PeriodResult;
  thresholdEur: number;
  thresholdBgn: number;
  testId: string;
}) {
  const { t, locale } = await getI18n();
  const style = LEVEL_STYLE[period.level];
  const width = Math.min(100, period.pct);
  const money = (v: number, c: 'EUR' | 'BGN') => formatMoney(v, c, locale);
  const pct = (v: number) => formatNumber(v, locale);

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-5" data-testid={testId}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">{title}</h2>
          <p className="text-xs text-slate-500">
            {formatDate(period.from, locale)} – {formatDate(period.to, locale)} · {plural(locale, period.count, t.vat.incomeCount)}
          </p>
        </div>
        <span className={`whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ${style.badge}`}>
          {t.vat.levels[period.level]}
        </span>
      </div>

      <p className="mt-4 text-2xl font-semibold text-slate-900">{money(period.totalEur, 'EUR')}</p>
      <p className="text-sm text-slate-600">{money(period.totalBgn, 'BGN')}</p>

      <div
        className="relative mt-4 h-3 w-full overflow-hidden rounded-full bg-slate-100"
        role="progressbar"
        aria-valuenow={period.pct}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={`${title}: ${pct(period.pct)}%`}
      >
        <div className={`h-full ${style.bar}`} style={{ width: `${width}%` }} />
        {ALERT_STEPS.map((s) => (
          <span key={s} className="absolute top-0 h-full w-px bg-slate-400/70" style={{ left: `${s}%` }} />
        ))}
      </div>
      <div className="relative mt-1 h-4 text-[10px] text-slate-400" aria-hidden="true">
        {ALERT_STEPS.map((s) => (
          <span key={s} className="absolute -translate-x-1/2" style={{ left: `${s}%` }}>
            {s}%
          </span>
        ))}
      </div>

      <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1 text-xs text-slate-600">
        <dt>{t.vat.ofThresholdEur}</dt>
        <dd className="text-right font-medium text-slate-900">
          {fmt(t.vat.pctOf, { pct: pct(period.pctEur), amount: money(thresholdEur, 'EUR') })}
        </dd>
        <dt>{t.vat.ofThresholdBgn}</dt>
        <dd className="text-right font-medium text-slate-900">
          {fmt(t.vat.pctOf, { pct: pct(period.pctBgn), amount: money(thresholdBgn, 'BGN') })}
        </dd>
        <dt>{t.vat.remaining}</dt>
        <dd className="text-right font-medium text-slate-900">
          {money(period.remainingEur, 'EUR')} / {money(period.remainingBgn, 'BGN')}
        </dd>
        {period.projectedYearEndEur !== null ? (
          <>
            <dt>{t.vat.projectedYearEnd}</dt>
            <dd className="text-right font-medium text-slate-900">{money(period.projectedYearEndEur, 'EUR')}</dd>
          </>
        ) : null}
        <dt>{t.vat.projectedCrossing}</dt>
        <dd className="text-right font-medium text-slate-900">
          {period.level === 'exceeded'
            ? t.vat.crossingReached
            : period.projectedCrossingDate
              ? `~ ${formatDate(period.projectedCrossingDate, locale)}`
              : t.vat.crossingNone}
        </dd>
      </dl>
    </section>
  );
}
