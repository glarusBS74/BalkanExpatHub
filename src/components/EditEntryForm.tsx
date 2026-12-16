'use client';

import Link from 'next/link';
import { useActionState, useEffect } from 'react';
import { updateEntry, type EntryActionState } from '@/app/app/actions';
import { useConversion } from '@/components/ConversionModal';
import { EntryFields, type EntryDefaults } from '@/components/EntryFields';
import { useI18n } from '@/i18n/client';

export function EditEntryForm({ id, defaults }: { id: string; defaults: EntryDefaults }) {
  const { t } = useI18n();
  const { open } = useConversion();
  const [state, action, pending] = useActionState<EntryActionState, FormData>(updateEntry, null);

  useEffect(() => {
    if (state && !state.ok && state.code === 'trial_expired') open('trial_expired');
  }, [state, open]);

  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="id" value={id} />
      <EntryFields defaults={defaults} withStatus />
      {state && !state.ok ? (
        <p className="text-sm text-red-700" role="alert">
          {t.entry.errors[state.code]}
        </p>
      ) : null}
      <div className="flex items-center gap-3">
        <button
          type="submit"
          disabled={pending}
          className="rounded-lg bg-teal-700 px-4 py-2 text-sm font-medium text-white hover:bg-teal-800 disabled:opacity-50"
        >
          {pending ? t.common.saving : t.common.save}
        </button>
        <Link href="/app/vat" className="text-sm text-slate-600 hover:text-slate-900">
          {t.common.cancel}
        </Link>
      </div>
    </form>
  );
}
