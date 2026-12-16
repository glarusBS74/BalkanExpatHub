import { getI18n } from '@/i18n/server';

export async function VatDisclaimer({ compact = false }: { compact?: boolean }) {
  const { t } = await getI18n();
  if (compact) return <p className="text-xs text-slate-500">{t.disclaimer.vatCompact}</p>;
  return (
    <aside className="rounded-xl border border-slate-200 bg-slate-100 p-4 text-xs leading-relaxed text-slate-600" role="note">
      <p className="font-semibold text-slate-700">{t.disclaimer.vatTitle}</p>
      <p className="mt-1">{t.disclaimer.vatP1}</p>
      <p className="mt-1 font-medium">{t.disclaimer.vatP2}</p>
    </aside>
  );
}
