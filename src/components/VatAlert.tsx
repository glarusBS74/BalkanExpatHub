import { AlertTriangle, CheckCircle2, Info, OctagonAlert } from 'lucide-react';
import type { VatTracking } from '@/lib/vat';
import { getI18n } from '@/i18n/server';
import { fmt, formatDate, formatMoney } from '@/i18n/format';
import { Notice } from '@/components/ui';

const TONE = { notice: 'warning', warning: 'warning', critical: 'danger', exceeded: 'danger' } as const;

// Предупреждение спрямо най-сериозното ниво от двата периода (70/85/95/100 %),
// като се посочва кой период е по-близо до прага.
export async function VatAlert({ tracking, isVatRegistered }: { tracking: VatTracking; isVatRegistered: boolean }) {
  const { t, locale } = await getI18n();
  const icon = 'h-5 w-5';

  if (isVatRegistered) {
    return <Notice icon={<Info aria-hidden="true" className={icon} />}>{t.vat.alert.registered}</Notice>;
  }

  const { calendarYear: cy, rolling12m: r, overallLevel } = tracking;
  const lead = r.pct >= cy.pct ? { name: t.vat.periodNames.rolling, p: r } : { name: t.vat.periodNames.calendar, p: cy };
  const money = (v: number, c: 'EUR' | 'BGN') => formatMoney(v, c, locale);

  if (overallLevel === 'ok') {
    return (
      <Notice tone="success" icon={<CheckCircle2 aria-hidden="true" className={icon} />}>
        <span data-testid="vat-alert" data-level="ok">
          {t.vat.alert.ok}
        </span>
      </Notice>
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
  const Icon = overallLevel === 'exceeded' || overallLevel === 'critical' ? OctagonAlert : AlertTriangle;

  return (
    <Notice tone={TONE[overallLevel]} role="alert" icon={<Icon aria-hidden="true" className={icon} />}>
      <div data-testid="vat-alert" data-level={overallLevel}>
        <p className="font-display text-base font-semibold">{copy.title}</p>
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
    </Notice>
  );
}
