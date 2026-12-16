export function AiDisclaimer() {
  return (
    <aside className="rounded-xl border border-violet-200 bg-violet-50 p-4 text-xs leading-relaxed text-violet-950" role="note">
      <p className="font-semibold">AI разчитането е помощно</p>
      <p className="mt-1">
        Данните, категорията, счетоводната сметка и коментарът за ДДС са <strong>автоматични подсказки</strong> и може
        да съдържат грешки. Нищо не се осчетоводява, докато не прегледаш черновата и не натиснеш „Потвърди и добави“.
        AI помощникът <strong>не замества лицензиран счетоводител</strong> — проверявай важните документи с него.
      </p>
      <p className="mt-1 text-violet-800">
        Файлът се изпраща за обработка към Anthropic (Claude). Оригиналът се пази защитено (достъпен само за теб и
        хората с достъп до организацията) и се изтрива заедно със записа.
      </p>
    </aside>
  );
}
