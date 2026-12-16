'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import type { PostgrestError } from '@supabase/supabase-js';
import { createAdminClient } from '@/lib/supabase/admin';
import { getSessionUser, getSupabase, type SessionUser } from '@/lib/session.server';
import { getTrialState } from '@/lib/trial.server';
import { parseEntryForm, type EntryFormError } from '@/lib/entries';

// Кодове за грешки — текстът идва от речника (entry.errors) в браузъра.
export type EntryErrorCode = EntryFormError | 'entry_limit_reached' | 'trial_expired' | 'not_allowed' | 'missing' | 'failed';
export type EntryActionState = { ok: true } | { ok: false; code: EntryErrorCode } | null;

const fail = (code: EntryErrorCode): EntryActionState => ({ ok: false, code });

// Лимитът от 10 записа за гост, изтеклият пробен период и ролите се пазят в
// базата (тригер + RLS). Всяко добавяне/редакция/изтриване се записва
// автоматично в audit_logs от тригера audit_row_change.
function mapDbError(error: PostgrestError, user: SessionUser): EntryActionState {
  if (error.message.includes('guest_entry_limit_reached')) return fail('entry_limit_reached');
  if (error.code === '42501') return fail(user.isAnonymous ? 'trial_expired' : 'not_allowed');
  console.error('entries action failed', error);
  return fail('failed');
}

// 0 засегнати реда = RLS е отказал (само за четене) или записът не съществува.
async function noRowsError(user: SessionUser): Promise<EntryActionState> {
  if (user.isAnonymous && (await getTrialState(await getSupabase(), user)).status === 'trial_expired') {
    return fail('trial_expired');
  }
  return fail('not_allowed');
}

function revalidateEntries() {
  revalidatePath('/app', 'layout');
}

export async function addEntry(_prev: EntryActionState, formData: FormData): Promise<EntryActionState> {
  const user = await getSessionUser();
  if (!user) return fail('not_allowed');

  const organizationId = String(formData.get('organization_id') ?? '');
  if (!organizationId) return fail('missing');

  // Ръчно добавените записи винаги са потвърдени.
  const parsed = parseEntryForm(formData, { status: 'confirmed' });
  if (!parsed.ok) return fail(parsed.code);

  const supabase = await getSupabase();
  const { error } = await supabase
    .from('entries_and_documents')
    .insert({ ...parsed.value, status: 'confirmed', organization_id: organizationId });

  if (error) return mapDbError(error, user);
  revalidateEntries();
  return { ok: true };
}

export async function updateEntry(_prev: EntryActionState, formData: FormData): Promise<EntryActionState> {
  const user = await getSessionUser();
  if (!user) return fail('not_allowed');

  const id = String(formData.get('id') ?? '');
  if (!id) return fail('missing');

  const parsed = parseEntryForm(formData);
  if (!parsed.ok) return fail(parsed.code);

  const supabase = await getSupabase();
  const { data, error } = await supabase.from('entries_and_documents').update(parsed.value).eq('id', id).select('id');

  if (error) return mapDbError(error, user);
  if (!data || data.length === 0) return noRowsError(user);

  revalidateEntries();
  redirect('/app/vat?saved=1');
}

export async function deleteEntry(_prev: EntryActionState, formData: FormData): Promise<EntryActionState> {
  const user = await getSessionUser();
  if (!user) return fail('not_allowed');

  const id = String(formData.get('id') ?? '');
  if (!id) return fail('missing');

  const supabase = await getSupabase();
  const { data, error } = await supabase.from('entries_and_documents').delete().eq('id', id).select('id, file_path');

  if (error) return mapDbError(error, user);
  if (!data || data.length === 0) return noRowsError(user);

  // Оригиналният документ (ако има) се трие след успешното изтриване на записа.
  const filePath = (data[0] as { file_path: string | null }).file_path;
  if (filePath) {
    const { error: removeError } = await createAdminClient().storage.from('documents').remove([filePath]);
    if (removeError) console.error('document remove failed', removeError);
  }

  revalidateEntries();
  return { ok: true };
}
