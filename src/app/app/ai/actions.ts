'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { getSessionUser, getSupabase } from '@/lib/session.server';
import { parseEntryForm } from '@/lib/entries';

// Кодове за грешки — текстът идва от речника (ai.review.errors).
export type ReviewErrorCode = 'invalid' | 'not_allowed' | 'trial_expired' | 'already_reviewed' | 'needs_amount_date' | 'failed';
export type ReviewState = { ok: false; code: ReviewErrorCode } | null;

const fail = (code: ReviewErrorCode): ReviewState => ({ ok: false, code });

// „Потвърди и добави“ / „Отхвърли черновата“. Всичко става атомарно в
// review_ai_draft(): права, статус, корекции и събитие в audit_logs.
export async function reviewDraft(_prev: ReviewState, formData: FormData): Promise<ReviewState> {
  const user = await getSessionUser();
  if (!user) return fail('failed');

  const id = String(formData.get('id') ?? '');
  const decision = formData.get('decision') === 'reject' ? 'reject' : 'confirm';
  if (!id) return fail('invalid');

  let fields: Record<string, unknown> = {};
  if (decision === 'confirm') {
    const parsed = parseEntryForm(formData, { status: 'confirmed' });
    if (!parsed.ok) return fail(parsed.code === 'invalid_amount' || parsed.code === 'invalid_date' ? 'needs_amount_date' : 'invalid');
    const { status: _status, ...rest } = parsed.value;
    fields = rest;
  }

  const review = {
    category: String(formData.get('category') ?? '').trim().slice(0, 200) || null,
    account: String(formData.get('account') ?? '').trim().slice(0, 200) || null,
  };

  const supabase = await getSupabase();
  const { error } = await supabase.rpc('review_ai_draft', {
    p_entry_id: id,
    p_decision: decision,
    p_fields: fields,
    p_review: review,
    p_reason: String(formData.get('reason') ?? '').slice(0, 500) || null,
  });

  if (error) {
    const m = error.message;
    if (m.includes('draft_already_reviewed')) return fail('already_reviewed');
    if (m.includes('not_allowed')) return fail(user.isAnonymous ? 'trial_expired' : 'not_allowed');
    if (m.includes('entries_confirmed_chk')) return fail('needs_amount_date');
    console.error('review_ai_draft failed', error);
    return fail('failed');
  }

  revalidatePath('/app', 'layout');
  redirect(`/app/ai?reviewed=${decision === 'confirm' ? 'confirmed' : 'rejected'}`);
}
