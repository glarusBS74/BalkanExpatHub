'use client';

import { useActionState, useEffect } from 'react';
import { deleteEntry, type EntryActionState } from '@/app/app/actions';
import { useConversion } from '@/components/ConversionModal';

export function DeleteEntryButton({ id, label }: { id: string; label: string }) {
  const { open } = useConversion();
  const [state, action, pending] = useActionState<EntryActionState, FormData>(deleteEntry, null);

  useEffect(() => {
    if (state && !state.ok && state.code === 'trial_expired') open('trial_expired');
  }, [state, open]);

  return (
    <form
      action={action}
      onSubmit={(e) => {
        if (!window.confirm(`Да изтрия ли записа „${label}“? Действието се записва в одита.`)) e.preventDefault();
      }}
      className="inline"
    >
      <input type="hidden" name="id" value={id} />
      <button type="submit" disabled={pending} className="text-red-700 hover:underline disabled:opacity-50">
        {pending ? '…' : 'Изтрий'}
      </button>
      {state && !state.ok && state.code !== 'trial_expired' ? (
        <span className="ml-2 text-xs text-red-700">{state.message}</span>
      ) : null}
    </form>
  );
}
