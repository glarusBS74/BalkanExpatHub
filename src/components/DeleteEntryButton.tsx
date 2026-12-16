'use client';

import { useActionState, useEffect } from 'react';
import { Trash2 } from 'lucide-react';
import { deleteEntry, type EntryActionState } from '@/app/app/actions';
import { useConversion } from '@/components/ConversionModal';
import { Spinner } from '@/components/ui';
import { useI18n } from '@/i18n/client';
import { fmt } from '@/i18n/format';

export function DeleteEntryButton({ id, label }: { id: string; label: string }) {
  const { t } = useI18n();
  const { open } = useConversion();
  const [state, action, pending] = useActionState<EntryActionState, FormData>(deleteEntry, null);

  useEffect(() => {
    if (state && !state.ok && state.code === 'trial_expired') open('trial_expired');
  }, [state, open]);

  return (
    <form
      action={action}
      onSubmit={(e) => {
        if (!window.confirm(fmt(t.entry.deleteConfirm, { label }))) e.preventDefault();
      }}
      className="inline-flex items-center"
    >
      <input type="hidden" name="id" value={id} />
      <button
        type="submit"
        disabled={pending}
        title={t.common.delete}
        aria-label={`${t.common.delete}: ${label}`}
        className="grid h-10 w-10 cursor-pointer place-items-center rounded-xl text-muted transition-all duration-300 ease-out-soft hover:bg-brick-soft hover:text-brick active:scale-90 disabled:opacity-50"
      >
        {pending ? <Spinner /> : <Trash2 aria-hidden="true" className="h-[18px] w-[18px]" strokeWidth={1.9} />}
      </button>
      {state && !state.ok && state.code !== 'trial_expired' ? (
        <span className="ml-2 text-xs text-brick">{t.entry.errors[state.code]}</span>
      ) : null}
    </form>
  );
}
