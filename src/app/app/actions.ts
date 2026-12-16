'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import type { PostgrestError, SupabaseClient, User } from '@supabase/supabase-js';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { getTrialState } from '@/lib/trial.server';
import { parseEntryForm } from '@/lib/entries';

type ErrorCode = 'entry_limit_reached' | 'trial_expired' | 'not_allowed' | 'invalid' | 'failed';

export type EntryActionState = { ok: true } | { ok: false; code: ErrorCode; message: string } | null;

const fail = (code: ErrorCode, message: string): EntryActionState => ({ ok: false, code, message });

// Лимитът от 10 записа за гост, изтеклият пробен период и ролите се пазят в
// базата (тригер + RLS). Всяко добавяне/редакция/изтриване се записва
// автоматично в audit_logs от тригера audit_row_change.
function mapDbError(error: PostgrestError, isGuest: boolean): EntryActionState {
  if (error.message.includes('guest_entry_limit_reached')) {
    return fail('entry_limit_reached', 'Достигна лимита от 10 записа в пробния режим.');
  }
  if (error.code === '42501') {
    return isGuest
      ? fail('trial_expired', 'Пробният период изтече — данните са само за четене.')
      : fail('not_allowed', 'Нямаш права за промяна в тази организация.');
  }
  console.error('entries action failed', error);
  return fail('failed', 'Записът не беше запазен. Опитай отново.');
}

// 0 засегнати реда = RLS е отказал (само за четене) или записът не съществува.
async function noRowsError(supabase: SupabaseClient, user: User): Promise<EntryActionState> {
  if (user.is_anonymous && (await getTrialState(supabase, user)).status === 'trial_expired') {
    return fail('trial_expired', 'Пробният период изтече — данните са само за четене.');
  }
  return fail('not_allowed', 'Записът не е намерен или нямаш права да го променяш.');
}

function revalidateEntries() {
  revalidatePath('/app');
  revalidatePath('/app/vat');
}

export async function addEntry(_prev: EntryActionState, formData: FormData): Promise<EntryActionState> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return fail('failed', 'Няма активна сесия.');

  const organizationId = String(formData.get('organization_id') ?? '');
  if (!organizationId) return fail('invalid', 'Липсва организация.');

  // Ръчно добавените записи винаги са потвърдени.
  const parsed = parseEntryForm(formData, { status: 'confirmed' });
  if (!parsed.ok) return fail('invalid', parsed.message);

  const { error } = await supabase
    .from('entries_and_documents')
    .insert({ ...parsed.value, status: 'confirmed', organization_id: organizationId });

  if (error) return mapDbError(error, !!user.is_anonymous);
  revalidateEntries();
  return { ok: true };
}

export async function updateEntry(_prev: EntryActionState, formData: FormData): Promise<EntryActionState> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return fail('failed', 'Няма активна сесия.');

  const id = String(formData.get('id') ?? '');
  if (!id) return fail('invalid', 'Липсва запис.');

  const parsed = parseEntryForm(formData);
  if (!parsed.ok) return fail('invalid', parsed.message);

  const { data, error } = await supabase
    .from('entries_and_documents')
    .update(parsed.value)
    .eq('id', id)
    .select('id');

  if (error) return mapDbError(error, !!user.is_anonymous);
  if (!data || data.length === 0) return noRowsError(supabase, user);

  revalidateEntries();
  redirect('/app/vat?saved=1');
}

export async function deleteEntry(_prev: EntryActionState, formData: FormData): Promise<EntryActionState> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return fail('failed', 'Няма активна сесия.');

  const id = String(formData.get('id') ?? '');
  if (!id) return fail('invalid', 'Липсва запис.');

  const { data, error } = await supabase.from('entries_and_documents').delete().eq('id', id).select('id, file_path');

  if (error) return mapDbError(error, !!user.is_anonymous);
  if (!data || data.length === 0) return noRowsError(supabase, user);

  // Оригиналният документ (ако има) се трие след успешното изтриване на записа.
  const filePath = (data[0] as { file_path: string | null }).file_path;
  if (filePath) {
    const { error: removeError } = await createAdminClient().storage.from('documents').remove([filePath]);
    if (removeError) console.error('document remove failed', removeError);
  }

  revalidateEntries();
  return { ok: true };
}
