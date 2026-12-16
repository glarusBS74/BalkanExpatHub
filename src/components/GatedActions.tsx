'use client';

import { useState } from 'react';
import { useConversion } from '@/components/ConversionModal';
import type { ConversionReason } from '@/lib/trial';
import { useI18n } from '@/i18n/client';

// Действия, които за гост отварят модала за регистрация.
export function GatedActions({ isGuest }: { isGuest: boolean }) {
  const { t } = useI18n();
  const { open } = useConversion();
  const [notice, setNotice] = useState<string | null>(null);

  const gated = (reason: ConversionReason, memberAction: () => void) => () => {
    if (isGuest) open(reason);
    else memberAction();
  };
  const soon = () => setNotice(t.gated.comingSoon);
  const btn = 'rounded-lg border border-slate-300 px-3 py-1.5 text-sm hover:bg-slate-50';

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-4">
      <h2 className="text-sm font-semibold text-slate-900">{t.gated.title}</h2>
      <div className="mt-3 flex flex-wrap gap-2">
        <button onClick={gated('export_report', () => (window.location.href = '/api/export'))} className={btn}>
          {t.gated.export}
        </button>
        <button onClick={gated('vat_alerts', soon)} className={btn}>
          {t.gated.vatAlerts}
        </button>
        <button onClick={gated('invite_accountant', soon)} className={btn}>
          {t.gated.inviteAccountant}
        </button>
      </div>
      {isGuest ? <p className="mt-2 text-xs text-slate-500">{t.gated.requiresAccount}</p> : null}
      {notice ? <p className="mt-2 text-xs text-slate-600">{notice}</p> : null}
    </section>
  );
}
