'use server';

import { cookies } from 'next/headers';
import { LOCALE_COOKIE, isLocale } from '@/i18n/config';
import { getSessionUser, getSupabase } from '@/lib/session.server';

// Смяна на езика: бисквитка за 1 година + profiles.locale за регистрирани
// потребители (използва се за имейлите).
export async function setLocale(locale: string): Promise<void> {
  if (!isLocale(locale)) return;
  (await cookies()).set(LOCALE_COOKIE, locale, {
    path: '/',
    maxAge: 60 * 60 * 24 * 365,
    sameSite: 'lax',
    httpOnly: false,
  });

  const user = await getSessionUser();
  if (user && !user.isAnonymous) {
    const supabase = await getSupabase();
    const { error } = await supabase.from('profiles').update({ locale }).eq('id', user.id);
    if (error) console.error('profiles.locale update failed', error);
  }
}
