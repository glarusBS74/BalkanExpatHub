'use client';

import { useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { LOCALES, LOCALE_NAMES, type Locale } from '@/i18n/config';
import { setLocale } from '@/i18n/actions';
import { useI18n } from '@/i18n/client';

// Винаги видим в горната лента: смяната е мигновена (без презареждане на
// цялата страница) — сървърът пререндерира текущия изглед на новия език.
export function LanguageSwitcher({ className = '' }: { className?: string }) {
  const { locale, t } = useI18n();
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  return (
    <label className={`inline-flex items-center gap-1 text-sm ${className}`}>
      <span aria-hidden="true">🌐</span>
      <span className="sr-only">{t.common.language}</span>
      <select
        value={locale}
        disabled={pending}
        onChange={(e) => {
          const next = e.target.value as Locale;
          startTransition(async () => {
            await setLocale(next);
            router.refresh();
          });
        }}
        className="rounded-md border border-slate-300 bg-white py-1 pl-2 pr-7 text-sm focus:border-teal-600 focus:outline-none disabled:opacity-60"
        aria-label={t.common.language}
      >
        {LOCALES.map((l) => (
          <option key={l} value={l} lang={l}>
            {LOCALE_NAMES[l]}
          </option>
        ))}
      </select>
    </label>
  );
}
