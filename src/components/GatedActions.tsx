'use client';

import { useState } from 'react';
import { useConversion } from '@/components/ConversionModal';
import type { ConversionReason } from '@/lib/trial';

// Действия, които за гост отварят модала за регистрация.
export function GatedActions({ isGuest }: { isGuest: boolean }) {
  const { open } = useConversion();
  const [notice, setNotice] = useState<string | null>(null);

  const gated = (reason: ConversionReason, memberAction: () => void) => () => {
    if (isGuest) open(reason);
    else memberAction();
  };

  const soon = (what: string) => () => setNotice(`${what} се добавя в следващ етап.`);

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-4">
      <h2 className="text-sm font-semibold text-slate-900">Действия</h2>
      <div className="mt-3 flex flex-wrap gap-2">
        <button
          onClick={gated('export_report', () => (window.location.href = '/api/export'))}
          className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm hover:bg-slate-50"
        >
          ⬇ Експорт на отчет (CSV)
        </button>
        <button
          onClick={gated('vat_alerts', soon('Настройката за ДДС имейл аларми'))}
          className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm hover:bg-slate-50"
        >
          🔔 ДДС имейл аларми
        </button>
        <button
          onClick={gated('invite_accountant', soon('Каненето на счетоводител'))}
          className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm hover:bg-slate-50"
        >
          👤 Покани счетоводител
        </button>
      </div>
      {isGuest ? <p className="mt-2 text-xs text-slate-500">🔒 Изисква безплатен акаунт</p> : null}
      {notice ? <p className="mt-2 text-xs text-slate-600">{notice}</p> : null}
    </section>
  );
}
