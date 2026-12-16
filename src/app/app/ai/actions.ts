'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { parseEntryForm } from '@/lib/entries';

export type ReviewState =
  | { ok: false; code: 'invalid' | 'not_allowed' | 'trial_expired' | 'already_reviewed' | 'failed'; message: string }
  | null;

const fail = (code: Exclude<ReviewState, null>['code'], message: string): ReviewState => ({ ok: false, code, message });

// „Потвърди и добави“ / „Отхвърли черновата“. Всичко става атомарно в
// review_ai_draft(): права, статус, корекции и събитие в audit_logs.
export async function reviewDraft(_prev: ReviewState, formData: FormData): Promise<ReviewState> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return fail('failed', 'Няма активна сесия.');

  const id = String(formData.get('id') ?? '');
  const decision = formData.get('decision') === 'reject' ? 'reject' : 'confirm';
  if (!id) return fail('invalid', 'Липсва чернова.');

  let fields: Record<string, unknown> = {};
  if (decision === 'confirm') {
    const parsed = parseEntryForm(formData, { status: 'confirmed' });
    if (!parsed.ok) return fail('invalid', parsed.message);
    const { status: _status, ...rest } = parsed.value;
    fields = rest;
  }

  const review = {
    category: String(formData.get('category') ?? '').trim().slice(0, 200) || null,
    account: String(formData.get('account') ?? '').trim().slice(0, 200) || null,
  };

  const { error } = await supabase.rpc('review_ai_draft', {
    p_entry_id: id,
    p_decision: decision,
    p_fields: fields,
    p_review: review,
    p_reason: String(formData.get('reason') ?? '').slice(0, 500) || null,
  });

  if (error) {
    const m = error.message;
    if (m.includes('draft_already_reviewed')) return fail('already_reviewed', 'Тази чернова вече е прегледана.');
    if (m.includes('not_allowed')) {
      return user.is_anonymous
        ? fail('trial_expired', 'Пробният период изтече — черновите са само за четене.')
        : fail('not_allowed', 'Нямаш права да потвърждаваш документи в тази организация.');
    }
    if (m.includes('entries_confirmed_chk')) {
      return fail('invalid', 'За потвърден приход са нужни сума в EUR/BGN и дата на данъчното събитие.');
    }
    console.error('review_ai_draft failed', error);
    return fail('failed', 'Не успяхме да запазим прегледа. Опитай пак.');
  }

  revalidatePath('/app');
  revalidatePath('/app/vat');
  revalidatePath('/app/ai');
  redirect(`/app/ai?reviewed=${decision === 'confirm' ? 'confirmed' : 'rejected'}`);
}
