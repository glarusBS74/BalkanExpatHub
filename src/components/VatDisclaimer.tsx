export function VatDisclaimer({ compact = false }: { compact?: boolean }) {
  if (compact) {
    return (
      <p className="text-xs text-slate-500">
        Изчисленията са помощни и не са данъчна консултация — подлежат на проверка от счетоводител.
      </p>
    );
  }
  return (
    <aside className="rounded-xl border border-slate-200 bg-slate-100 p-4 text-xs leading-relaxed text-slate-600" role="note">
      <p className="font-semibold text-slate-700">Важно</p>
      <p className="mt-1">
        Изчисленията са <strong>помощни и информативни</strong> и не представляват данъчна или счетоводна консултация.
        Те се базират само на въведените от теб данни: потвърдени приходи по дата на данъчното събитие, превалутирани по
        фиксирания курс 1 EUR = 1,95583 лв. Не се отчитат автоматично освободени доставки, вътреобщностни доставки,
        продажба на дълготрайни активи и други изключения по ЗДДС.
      </p>
      <p className="mt-1">
        Преди да вземеш решение за регистрация по ДДС, <strong>провери данните със своя счетоводител</strong> или в НАП.
      </p>
    </aside>
  );
}
