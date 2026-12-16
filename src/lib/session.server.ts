import { cache } from 'react';
import { createClient } from '@/lib/supabase/server';

// Кеширане за ЕДНА заявка (React cache): layout-ът и страницата споделят един
// Supabase клиент и една проверка на сесията вместо да ги повтарят.

export const getSupabase = cache(createClient);

export interface SessionUser {
  id: string;
  email: string | null;
  isAnonymous: boolean;
}

/**
 * getClaims() проверява подписа на JWT локално (асиметрични ключове) — без
 * мрежова заявка към Supabase Auth при всяко зареждане. При стари проекти
 * със симетричен ключ SDK-то само прави заявка към Auth.
 */
export const getSessionUser = cache(async (): Promise<SessionUser | null> => {
  const supabase = await getSupabase();
  const { data, error } = await supabase.auth.getClaims();
  const claims = data?.claims;
  if (error || !claims?.sub) return null;
  return {
    id: claims.sub,
    email: typeof claims.email === 'string' && claims.email ? claims.email : null,
    isAnonymous: claims.is_anonymous === true,
  };
});
