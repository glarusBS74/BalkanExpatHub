import { cache } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { computeTrialState, type TrialProfile, type TrialState } from '@/lib/trial';
import { getSessionUser, getSupabase } from '@/lib/session.server';

// Сървърна проверка на пробния период за потребител.
export async function getTrialState(supabase: SupabaseClient, user: { id: string }): Promise<TrialState> {
  const { data: profile, error } = await supabase
    .from('profiles')
    .select('is_guest, trial_expires_at, ai_guest_used_count, ai_guest_limit, guest_manual_entry_limit')
    .eq('id', user.id)
    .single<TrialProfile>();

  if (error || !profile) {
    throw new Error(`Profile not found for user ${user.id}: ${error?.message ?? 'no row'}`);
  }

  let manualUsed = 0;
  if (profile.is_guest) {
    const { count } = await supabase
      .from('entries_and_documents')
      .select('id', { count: 'exact', head: true })
      .eq('created_by', user.id)
      .eq('source', 'manual');
    manualUsed = count ?? 0;
  }

  return computeTrialState(profile, manualUsed);
}

/** Пробният статус на текущия потребител — веднъж на заявка (layout + страница). */
export const getCurrentTrial = cache(async (): Promise<TrialState | null> => {
  const user = await getSessionUser();
  if (!user) return null;
  return getTrialState(await getSupabase(), user);
});
