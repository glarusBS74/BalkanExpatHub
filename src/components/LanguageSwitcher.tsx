'use client';

import { useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { ChevronDown, Globe } from 'lucide-react';
import { LOCALES, LOCALE_NAMES, type Locale } from '@/i18n/config';
import { setLocale } from '@/i18n/actions';
import { useI18n } from '@/i18n/client';
import { cx } from '@/components/ui';

// Винаги видим: смяната е мигновена (сървърът пререндерира изгледа на новия език).
export function LanguageSwitcher({ className = '' }: { className?: string }) {
  const { locale, t } = useI18n();
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  return (
    <label
      className={cx(
        'group relative inline-flex h-11 cursor-pointer items-center rounded-2xl border border-line bg-paper/80 pl-3 pr-2 text-sm font-semibold text-forest',
        'transition-all duration-300 ease-out-soft hover:border-sage hover:bg-white hover:shadow-soft',
        pending && 'opacity-70',
        className,
      )}
    >
      <Globe aria-hidden="true" className={cx('h-[18px] w-[18px] text-olive transition-transform duration-500', pending ? 'animate-spin' : 'group-hover:rotate-[20deg]')} strokeWidth={1.9} />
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
        className="cursor-pointer appearance-none bg-transparent py-2 pl-2 pr-6 font-semibold focus:outline-none"
        aria-label={t.common.language}
      >
        {LOCALES.map((l) => (
          <option key={l} value={l} lang={l}>
            {LOCALE_NAMES[l]}
          </option>
        ))}
      </select>
      <ChevronDown aria-hidden="true" className="pointer-events-none absolute right-2.5 h-4 w-4 text-muted transition-transform duration-300 group-hover:translate-y-0.5" />
    </label>
  );
}
