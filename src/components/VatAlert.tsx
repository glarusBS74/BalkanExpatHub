import { formatDate, formatMoney, type VatTracking } from '@/lib/vat';

// Предупреждение спрямо най-сериозното ниво от двата периода (70/85/95/100 %).
export function VatAlert({ tracking, isVatRegistered }: { tracking: VatTracking; isVatRegistered: boolean }) {
  if (isVatRegistered) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-700">
        Организацията е отбелязана като регистрирана по ДДС — таблото е само за информация.
      </div>
    );
  }

  const { calendarYear: cy, rolling12m: r, overallLevel } = tracking;
  const lead = r.pct >= cy.pct ? { name: 'последните 12 месеца', p: r } : { name: 'текущата година', p: cy };

  const content: Record<typeof overallLevel, { tone: string; title: string; text: string } | null> = {
    ok: null,
    notice: {
      tone: 'border-yellow-200 bg-yellow-50 text-yellow-900',
      title: `Оборотът за ${lead.name} надхвърли 70 % от прага`,
      text: 'Следи редовно приходите си и уведоми счетоводителя си.',
    },
    warning: {
      tone: 'border-orange-200 bg-orange-50 text-orange-900',
      title: `Оборотът за ${lead.name} надхвърли 85 % от прага`,
      text: 'Наближаваш прага. Обсъди със счетоводител дали и кога ще се наложи регистрация по ДДС.',
    },
    critical: {
      tone: 'border-red-200 bg-red-50 text-red-900',
      title: `Оборотът за ${lead.name} надхвърли 95 % от прага`,
      text: 'Следващият приход може да доведе до задължителна регистрация. Свържи се със счетоводител сега.',
    },
    exceeded: {
      tone: 'border-red-300 bg-red-100 text-red-950',
      title: `Прагът от ${formatMoney(tracking.thresholdEur, 'EUR')} (${formatMoney(tracking.thresholdBgn, 'BGN')}) е достигнат`,
      text: 'Според въведените данни оборотът достига прага за задължителна регистрация по ДДС. Законът предвижда кратки срокове за подаване на заявление — провери незабавно със счетоводител.',
    },
  };

  const c = content[overallLevel];
  if (!c) {
    return (
      <div className="rounded-xl border border-teal-200 bg-teal-50 px-4 py-3 text-sm text-teal-900" data-testid="vat-alert" data-level="ok">
        Оборотът е под 70 % от прага и за двата периода.
      </div>
    );
  }

  return (
    <div className={`rounded-xl border px-4 py-3 text-sm ${c.tone}`} role="alert" data-testid="vat-alert" data-level={overallLevel}>
      <p className="font-semibold">⚠ {c.title}</p>
      <p className="mt-1">{c.text}</p>
      {overallLevel !== 'exceeded' && lead.p.projectedCrossingDate ? (
        <p className="mt-1">
          При темпото от последните 90 дни (~{formatMoney(tracking.dailyRunRateEur, 'EUR')}/ден) прагът може да бъде
          достигнат около <strong>{formatDate(lead.p.projectedCrossingDate)}</strong>.
        </p>
      ) : null}
    </div>
  );
}
