import { ALERT_STEPS, formatDate, formatMoney, type PeriodResult, type VatLevel } from '@/lib/vat';

export const LEVEL_STYLE: Record<VatLevel, { bar: string; badge: string; label: string }> = {
  ok: { bar: 'bg-teal-600', badge: 'bg-teal-50 text-teal-800', label: 'Под 70 %' },
  notice: { bar: 'bg-yellow-500', badge: 'bg-yellow-50 text-yellow-800', label: 'Над 70 %' },
  warning: { bar: 'bg-orange-500', badge: 'bg-orange-50 text-orange-800', label: 'Над 85 %' },
  critical: { bar: 'bg-red-600', badge: 'bg-red-50 text-red-800', label: 'Над 95 %' },
  exceeded: { bar: 'bg-red-800', badge: 'bg-red-100 text-red-900', label: 'Прагът е достигнат' },
};

export function VatProgressCard({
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
  const style = LEVEL_STYLE[period.level];
  const width = Math.min(100, period.pct);

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-5" data-testid={testId}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">{title}</h2>
          <p className="text-xs text-slate-500">
            {formatDate(period.from)} – {formatDate(period.to)} · {period.count} прихода
          </p>
        </div>
        <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${style.badge}`}>{style.label}</span>
      </div>

      <p className="mt-4 text-2xl font-semibold text-slate-900">{formatMoney(period.totalEur, 'EUR')}</p>
      <p className="text-sm text-slate-600">{formatMoney(period.totalBgn, 'BGN')}</p>

      <div
        className="relative mt-4 h-3 w-full overflow-hidden rounded-full bg-slate-100"
        role="progressbar"
        aria-valuenow={period.pct}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={`${title}: ${period.pct}% от прага`}
      >
        <div className={`h-full ${style.bar}`} style={{ width: `${width}%` }} />
        {ALERT_STEPS.map((s) => (
          <span key={s} className="absolute top-0 h-full w-px bg-slate-400/70" style={{ left: `${s}%` }} />
        ))}
      </div>
      <div className="relative mt-1 h-4 text-[10px] text-slate-400">
        {ALERT_STEPS.map((s) => (
          <span key={s} className="absolute -translate-x-1/2" style={{ left: `${s}%` }}>
            {s}%
          </span>
        ))}
      </div>

      <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1 text-xs text-slate-600">
        <dt>От прага (EUR)</dt>
        <dd className="text-right font-medium text-slate-900">
          {period.pctEur}% от {formatMoney(thresholdEur, 'EUR')}
        </dd>
        <dt>От прага (BGN)</dt>
        <dd className="text-right font-medium text-slate-900">
          {period.pctBgn}% от {formatMoney(thresholdBgn, 'BGN')}
        </dd>
        <dt>Остават до прага</dt>
        <dd className="text-right font-medium text-slate-900">
          {formatMoney(period.remainingEur, 'EUR')} / {formatMoney(period.remainingBgn, 'BGN')}
        </dd>
        {period.projectedYearEndEur !== null ? (
          <>
            <dt>Прогноза към 31.12</dt>
            <dd className="text-right font-medium text-slate-900">{formatMoney(period.projectedYearEndEur, 'EUR')}</dd>
          </>
        ) : null}
        <dt>Прогнозно достигане</dt>
        <dd className="text-right font-medium text-slate-900">
          {period.level === 'exceeded'
            ? 'достигнат'
            : period.projectedCrossingDate
              ? `~ ${formatDate(period.projectedCrossingDate)}`
              : 'не се очаква скоро'}
        </dd>
      </dl>
    </section>
  );
}
