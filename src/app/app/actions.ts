'use server';

import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';

export type AddEntryState =
  | { ok: true }
  | { ok: false; code: 'entry_limit_reached' | 'trial_expired' | 'invalid' | 'failed'; message: string }
  | null;

// Добавя ръчен приход. Лимитът от 10 записа за гост и изтеклия пробен период
// ги пази базата (тригер + RLS) — тук само превеждаме грешката.
export async function addEntry(_prev: AddEntryState, formData: FormData): Promise<AddEntryState> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { ok: false, code: 'failed', message: 'Няма активна сесия.' };

  const organizationId = String(formData.get('organization_id') ?? '');
  const amount = Number(String(formData.get('amount') ?? '').replace(',', '.'));
  const currency = formData.get('currency') === 'BGN' ? 'BGN' : 'EUR';
  const date = String(formData.get('tax_event_date') ?? '');
  const counterparty = String(formData.get('counterparty_name') ?? '').trim().slice(0, 200);
  const description = String(formData.get('description') ?? '').trim().slice(0, 1000);

  if (!organizationId || !Number.isFinite(amount) || amount <= 0 || amount > 1e10 || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return { ok: false, code: 'invalid', message: 'Попълни положителна сума и дата.' };
  }

  const { error } = await supabase.from('entries_and_documents').insert({
    organization_id: organizationId,
    entry_type: 'income',
    status: 'confirmed',
    original_currency: currency,
    amount_original: amount,
    amount_eur: currency === 'EUR' ? amount : null,
    amount_bgn: currency === 'BGN' ? amount : null,
    tax_event_date: date,
    counterparty_name: counterparty || null,
    description: description || null,
  });

  if (error) {
    if (error.message.includes('guest_entry_limit_reached')) {
      return { ok: false, code: 'entry_limit_reached', message: 'Достигна лимита от 10 записа в пробния режим.' };
    }
    if (error.code === '42501') {
      return { ok: false, code: 'trial_expired', message: 'Пробният период изтече — данните са само за четене.' };
    }
    console.error('addEntry failed', error);
    return { ok: false, code: 'failed', message: 'Записът не беше запазен. Опитай отново.' };
  }

  revalidatePath('/app');
  return { ok: true };
}
