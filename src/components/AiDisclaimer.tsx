import { getI18n } from '@/i18n/server';

export async function AiDisclaimer() {
  const { t } = await getI18n();
  return (
    <aside className="rounded-xl border border-violet-200 bg-violet-50 p-4 text-xs leading-relaxed text-violet-950" role="note">
      <p className="font-semibold">{t.disclaimer.aiTitle}</p>
      <p className="mt-1">{t.disclaimer.aiP1}</p>
      <p className="mt-1 text-violet-800">{t.disclaimer.aiP2}</p>
    </aside>
  );
}
