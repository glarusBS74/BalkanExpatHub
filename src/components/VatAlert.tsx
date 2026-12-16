import type { VatTracking } from '@/lib/vat';
import { getI18n } from '@/i18n/server';
import { fmt, formatDate, formatMoney } from '@/i18n/format';

const TONE = {
  notice: 'border-yellow-200 bg-yellow-50 text-yellow-900',
  warning: 'border-orange-200 bg-orange-50 text-orange-900',
  critical: 'border-red-200 bg-red-50 text-red-900',
  exceeded: 'border-red-300 bg-red-100 text-red-950',
} as const;

// Предупреждение спрямо най-сериозното ниво от двата периода (70/85/95/100 %),
// като се посочва кой период е по-близо до прага.
export async function VatAlert({ tracking, isVatRegistered }: { tracking: VatTracking; isVatRegistered: boolean }) {
  const { t, locale } = await getI18n();

  if (isVatRegistered) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-700">{t.vat.alert.registered}</div>
    );
  }

  const { calendarYear: cy, rolling12m: r, overallLevel } = tracking;
  const lead = r.pct >= cy.pct ? { name: t.vat.periodNames.rolling, p: r } : { name: t.vat.periodNames.calendar, p: cy };
  const money = (v: number, c: 'EUR' | 'BGN') => formatMoney(v, c, locale);

  if (overallLevel === 'ok') {
    return (
      <div className="rounded-xl border border-teal-200 bg-teal-50 px-4 py-3 text-sm text-teal-900" data-testid="vat-alert" data-level="ok">
        {t.vat.alert.ok}
      </div>
    );
  }

  const a = t.vat.alert;
  const copy = {
    notice: { title: fmt(a.noticeTitle, { period: lead.name }), text: a.noticeText },
    warning: { title: fmt(a.warningTitle, { period: lead.name }), text: a.warningText },
    critical: { title: fmt(a.criticalTitle, { period: lead.name }), text: a.criticalText },
    exceeded: {
      title: fmt(a.exceededTitle, { eur: money(tracking.thresholdEur, 'EUR'), bgn: money(tracking.thresholdBgn, 'BGN') }),
      text: a.exceededText,
    },
  }[overallLevel];

  return (
    <div className={`rounded-xl border px-4 py-3 text-sm ${TONE[overallLevel]}`} role="alert" data-testid="vat-alert" data-level={overallLevel}>
      <p className="font-semibold">⚠ {copy.title}</p>
      <p className="mt-1">{copy.text}</p>
      {overallLevel !== 'exceeded' && lead.p.projectedCrossingDate ? (
        <p className="mt-1">
          {fmt(a.forecast, {
            rate: money(tracking.dailyRunRateEur, 'EUR'),
            date: formatDate(lead.p.projectedCrossingDate, locale),
          })}
        </p>
      ) : null}
    </div>
  );
}
