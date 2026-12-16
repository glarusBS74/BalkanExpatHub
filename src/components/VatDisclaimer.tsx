import { Info } from 'lucide-react';
import { getI18n } from '@/i18n/server';

export async function VatDisclaimer({ compact = false }: { compact?: boolean }) {
  const { t } = await getI18n();
  if (compact) {
    return (
      <p className="flex items-start gap-1.5 text-xs text-muted">
        <Info aria-hidden="true" className="mt-0.5 h-3.5 w-3.5 shrink-0" /> {t.disclaimer.vatCompact}
      </p>
    );
  }
  return (
    <aside className="flex gap-3 rounded-soft border border-line bg-cream/70 p-5 text-sm leading-relaxed text-muted" role="note">
      <Info aria-hidden="true" className="mt-0.5 h-5 w-5 shrink-0 text-olive" strokeWidth={1.9} />
      <div>
        <p className="font-display font-semibold text-forest">{t.disclaimer.vatTitle}</p>
        <p className="mt-1">{t.disclaimer.vatP1}</p>
        <p className="mt-1 font-semibold text-forest">{t.disclaimer.vatP2}</p>
      </div>
    </aside>
  );
}
