'use client';

import { useActionState, useEffect, useRef } from 'react';
import { addEntry, type EntryActionState } from '@/app/app/actions';
import { useConversion } from '@/components/ConversionModal';
import { EntryFields } from '@/components/EntryFields';
import { useI18n } from '@/i18n/client';

export function EntryForm({ organizationId, readOnly }: { organizationId: string; readOnly: boolean }) {
  const { t } = useI18n();
  const { open } = useConversion();
  const [state, action, pending] = useActionState<EntryActionState, FormData>(addEntry, null);
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (!state) return;
    if (state.ok) formRef.current?.reset();
    else if (state.code === 'entry_limit_reached' || state.code === 'trial_expired') open(state.code);
  }, [state, open]);

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-4">
      <h2 className="text-sm font-semibold text-slate-900">{t.entry.newTitle}</h2>
      <form ref={formRef} action={action} className="mt-3 space-y-3">
        <input type="hidden" name="organization_id" value={organizationId} />
        <EntryFields disabled={readOnly} />
        <button
          type="submit"
          disabled={pending || readOnly}
          className="rounded-lg bg-teal-700 px-4 py-2 text-sm font-medium text-white hover:bg-teal-800 disabled:opacity-50"
        >
          {pending ? t.common.adding : t.common.add}
        </button>
      </form>
      {state && !state.ok ? (
        <p className="mt-2 text-sm text-red-700" role="alert">
          {t.entry.errors[state.code]}
        </p>
      ) : null}
      {state?.ok ? (
        <p className="mt-2 text-sm text-teal-700" role="status">
          {t.entry.added}
        </p>
      ) : null}
      {readOnly ? <p className="mt-2 text-xs text-slate-500">{t.entry.readOnlyExpired}</p> : null}
    </section>
  );
}
