import { ALERT_STEPS, type PeriodResult, type VatLevel } from '@/lib/vat';
import { getI18n } from '@/i18n/server';
import { fmt, formatDate, formatMoney, formatNumber, plural } from '@/i18n/format';
import { Badge, Card } from '@/components/ui';

export const LEVEL_STYLE: Record<VatLevel, { bar: string; tone: 'olive' | 'ochre' | 'clay' | 'brick' }> = {
  ok: { bar: 'bg-olive', tone: 'olive' },
  notice: { bar: 'bg-[#b88a2c]', tone: 'ochre' },
  warning: { bar: 'bg-[#b5652a]', tone: 'clay' },
  critical: { bar: 'bg-brick', tone: 'brick' },
  exceeded: { bar: 'bg-brick', tone: 'brick' },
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

  const rows: Array<[string, string]> = [
    [t.vat.ofThresholdEur, fmt(t.vat.pctOf, { pct: pct(period.pctEur), amount: money(thresholdEur, 'EUR') })],
    [t.vat.ofThresholdBgn, fmt(t.vat.pctOf, { pct: pct(period.pctBgn), amount: money(thresholdBgn, 'BGN') })],
    [t.vat.remaining, `${money(period.remainingEur, 'EUR')} / ${money(period.remainingBgn, 'BGN')}`],
  ];
  if (period.projectedYearEndEur !== null) rows.push([t.vat.projectedYearEnd, money(period.projectedYearEndEur, 'EUR')]);
  rows.push([
    t.vat.projectedCrossing,
    period.level === 'exceeded'
      ? t.vat.crossingReached
      : period.projectedCrossingDate
        ? `~ ${formatDate(period.projectedCrossingDate, locale)}`
        : t.vat.crossingNone,
  ]);

  return (
    <Card data-testid={testId}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-semibold text-forest">{title}</h2>
          <p className="mt-0.5 text-xs text-muted">
            {formatDate(period.from, locale)} – {formatDate(period.to, locale)} · {plural(locale, period.count, t.vat.incomeCount)}
          </p>
        </div>
        <Badge tone={style.tone}>{t.vat.levels[period.level]}</Badge>
      </div>

      <p className="mt-5 font-display text-4xl font-semibold tabular-nums text-forest">{money(period.totalEur, 'EUR')}</p>
      <p className="mt-0.5 text-sm tabular-nums text-muted">{money(period.totalBgn, 'BGN')}</p>

      <div
        className="relative mt-5 h-3.5 w-full overflow-hidden rounded-full bg-sage-soft"
        role="progressbar"
        aria-valuenow={period.pct}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={`${title}: ${pct(period.pct)}%`}
      >
        <div className={`h-full origin-left animate-grow rounded-full ${style.bar}`} style={{ width: `${width}%` }} />
        {ALERT_STEPS.map((s) => (
          <span key={s} className="absolute top-0 h-full w-0.5 bg-paper/90" style={{ left: `${s}%` }} />
        ))}
      </div>
      <div className="relative mt-1.5 h-4 text-[11px] font-semibold text-muted" aria-hidden="true">
        {ALERT_STEPS.map((s) => (
          <span key={s} className="absolute -translate-x-1/2" style={{ left: `${s}%` }}>
            {s}%
          </span>
        ))}
      </div>

      <dl className="mt-4 divide-y divide-line/70 text-sm">
        {rows.map(([k, v]) => (
          <div key={k} className="flex items-baseline justify-between gap-4 py-2">
            <dt className="text-muted">{k}</dt>
            <dd className="text-right font-semibold tabular-nums text-ink">{v}</dd>
          </div>
        ))}
      </dl>
    </Card>
  );
}
