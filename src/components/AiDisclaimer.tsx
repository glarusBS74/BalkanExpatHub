import { Sparkles } from 'lucide-react';
import { getI18n } from '@/i18n/server';

export async function AiDisclaimer() {
  const { t } = await getI18n();
  return (
    <aside className="flex gap-3 rounded-soft border border-sage/50 bg-sage-soft/50 p-5 text-sm leading-relaxed text-forest" role="note">
      <Sparkles aria-hidden="true" className="mt-0.5 h-5 w-5 shrink-0 text-olive" strokeWidth={1.9} />
      <div>
        <p className="font-display font-semibold">{t.disclaimer.aiTitle}</p>
        <p className="mt-1">{t.disclaimer.aiP1}</p>
        <p className="mt-1 text-muted">{t.disclaimer.aiP2}</p>
      </div>
    </aside>
  );
}
