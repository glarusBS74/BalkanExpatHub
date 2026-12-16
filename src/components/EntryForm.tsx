'use client';

import { useActionState, useEffect, useRef } from 'react';
import { CheckCircle2, Plus } from 'lucide-react';
import { addEntry, type EntryActionState } from '@/app/app/actions';
import { useConversion } from '@/components/ConversionModal';
import { EntryFields } from '@/components/EntryFields';
import { Button, Card, CardTitle, Notice, Spinner } from '@/components/ui';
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
    <Card>
      <CardTitle>{t.entry.newTitle}</CardTitle>
      <form ref={formRef} action={action} className="mt-5 space-y-5">
        <input type="hidden" name="organization_id" value={organizationId} />
        <EntryFields disabled={readOnly} />
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" size="lg" disabled={pending || readOnly}>
            {pending ? <Spinner /> : <Plus aria-hidden="true" className="h-5 w-5" />}
            {pending ? t.common.adding : t.common.add}
          </Button>
          {state?.ok ? (
            <span className="flex animate-pop items-center gap-1.5 text-sm font-semibold text-olive" role="status">
              <CheckCircle2 aria-hidden="true" className="h-5 w-5" /> {t.entry.added}
            </span>
          ) : null}
        </div>
      </form>
      {state && !state.ok ? (
        <Notice tone="danger" role="alert" className="mt-4">
          {t.entry.errors[state.code]}
        </Notice>
      ) : null}
      {readOnly ? <p className="mt-3 text-sm text-muted">{t.entry.readOnlyExpired}</p> : null}
    </Card>
  );
}
