'use client';

import { useActionState, useEffect } from 'react';
import { Check } from 'lucide-react';
import { updateEntry, type EntryActionState } from '@/app/app/actions';
import { useConversion } from '@/components/ConversionModal';
import { EntryFields, type EntryDefaults } from '@/components/EntryFields';
import { Button, ButtonLink, Notice, Spinner } from '@/components/ui';
import { useI18n } from '@/i18n/client';

export function EditEntryForm({ id, defaults }: { id: string; defaults: EntryDefaults }) {
  const { t } = useI18n();
  const { open } = useConversion();
  const [state, action, pending] = useActionState<EntryActionState, FormData>(updateEntry, null);

  useEffect(() => {
    if (state && !state.ok && state.code === 'trial_expired') open('trial_expired');
  }, [state, open]);

  return (
    <form action={action} className="space-y-5">
      <input type="hidden" name="id" value={id} />
      <EntryFields defaults={defaults} withStatus />
      {state && !state.ok ? (
        <Notice tone="danger" role="alert">
          {t.entry.errors[state.code]}
        </Notice>
      ) : null}
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" size="lg" disabled={pending}>
          {pending ? <Spinner /> : <Check aria-hidden="true" className="h-5 w-5" />}
          {pending ? t.common.saving : t.common.save}
        </Button>
        <ButtonLink href="/app/vat" variant="ghost" size="lg">
          {t.common.cancel}
        </ButtonLink>
      </div>
    </form>
  );
}
