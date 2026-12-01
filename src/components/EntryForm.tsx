'use client';

import { useActionState, useEffect, useRef } from 'react';
import { addEntry, type AddEntryState } from '@/app/app/actions';
import { useConversion } from '@/components/ConversionModal';

export function EntryForm({ organizationId, readOnly }: { organizationId: string; readOnly: boolean }) {
  const { open } = useConversion();
  const [state, action, pending] = useActionState<AddEntryState, FormData>(addEntry, null);
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (!state) return;
    if (state.ok) formRef.current?.reset();
    else if (state.code === 'entry_limit_reached' || state.code === 'trial_expired') open(state.code);
  }, [state, open]);

  const today = new Date().toISOString().slice(0, 10);
  const input = 'rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none';

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-4">
      <h2 className="text-sm font-semibold text-slate-900">Нов приход (ръчно)</h2>
      <form ref={formRef} action={action} className="mt-3 grid gap-2 sm:grid-cols-6">
        <input type="hidden" name="organization_id" value={organizationId} />
        <input name="amount" inputMode="decimal" required placeholder="Сума" className={`${input} sm:col-span-1`} disabled={readOnly} />
        <select name="currency" className={`${input} sm:col-span-1`} defaultValue="EUR" disabled={readOnly}>
          <option value="EUR">EUR</option>
          <option value="BGN">BGN</option>
        </select>
        <input name="tax_event_date" type="date" required defaultValue={today} className={`${input} sm:col-span-1`} disabled={readOnly} />
        <input name="counterparty_name" placeholder="Контрагент" className={`${input} sm:col-span-1`} disabled={readOnly} />
        <input name="description" placeholder="Описание" className={`${input} sm:col-span-1`} disabled={readOnly} />
        <button
          type="submit"
          disabled={pending || readOnly}
          className="rounded-lg bg-teal-700 px-3 py-2 text-sm font-medium text-white hover:bg-teal-800 disabled:opacity-50 sm:col-span-1"
        >
          {pending ? 'Запис…' : 'Добави'}
        </button>
      </form>
      {state && !state.ok ? <p className="mt-2 text-sm text-red-700">{state.message}</p> : null}
      {readOnly ? <p className="mt-2 text-xs text-slate-500">Само за четене — пробният период изтече.</p> : null}
    </section>
  );
}
