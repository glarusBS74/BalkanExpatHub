// Езици на интерфейса. Добавянето на нов език = нов речник + ред тук.
export const LOCALES = ['bg', 'en', 'ru', 'de'] as const;
export type Locale = (typeof LOCALES)[number];

export const DEFAULT_LOCALE: Locale = 'en';
export const LOCALE_COOKIE = 'locale';

/** Имената на езиците винаги са на самия език — за да се разпознават в менюто. */
export const LOCALE_NAMES: Record<Locale, string> = {
  bg: 'Български',
  en: 'English',
  ru: 'Русский',
  de: 'Deutsch',
};

/** BCP 47 тагове за Intl (числа, валути, дати). */
export const INTL_LOCALE: Record<Locale, string> = {
  bg: 'bg-BG',
  en: 'en-GB',
  ru: 'ru-RU',
  de: 'de-DE',
};

export function isLocale(value: unknown): value is Locale {
  return typeof value === 'string' && (LOCALES as readonly string[]).includes(value);
}

/** Избира най-добрия поддържан език от Accept-Language хедъра. */
export function matchAcceptLanguage(header: string | null | undefined): Locale {
  if (!header) return DEFAULT_LOCALE;
  const ranked = header
    .split(',')
    .map((part) => {
      const [tag, ...params] = part.trim().split(';');
      const q = params.find((p) => p.trim().startsWith('q='));
      return { lang: tag.trim().toLowerCase().split('-')[0], q: q ? Number(q.trim().slice(2)) || 0 : 1 };
    })
    .filter((x) => x.lang && x.q > 0)
    .sort((a, b) => b.q - a.q);
  return ranked.find((x) => isLocale(x.lang))?.lang as Locale | undefined ?? DEFAULT_LOCALE;
}
