import { cache } from 'react';
import { cookies, headers } from 'next/headers';
import { LOCALE_COOKIE, isLocale, matchAcceptLanguage, type Locale } from '@/i18n/config';
import bg, { type Dictionary } from '@/i18n/dictionaries/bg';
import en from '@/i18n/dictionaries/en';
import ru from '@/i18n/dictionaries/ru';
import de from '@/i18n/dictionaries/de';

const DICTIONARIES: Record<Locale, Dictionary> = { bg, en, ru, de };

export function dictionaryFor(locale: Locale): Dictionary {
  return DICTIONARIES[locale];
}

/** Езикът на заявката: бисквитка → Accept-Language → английски. */
export const getLocale = cache(async (): Promise<Locale> => {
  const fromCookie = (await cookies()).get(LOCALE_COOKIE)?.value;
  if (isLocale(fromCookie)) return fromCookie;
  return matchAcceptLanguage((await headers()).get('accept-language'));
});

export const getI18n = cache(async () => {
  const locale = await getLocale();
  return { locale, t: DICTIONARIES[locale] };
});
