'use client';

import { useActionState, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import {
  createOrganization,
  switchOrganization,
  updateOrganization,
  type SettingsState,
} from '@/app/app/settings/actions';
import { useConversion } from '@/components/ConversionModal';
import { useI18n } from '@/i18n/client';
import { fmt } from '@/i18n/format';
import { ArrowLeftRight, Check, CheckCircle2, Plus } from 'lucide-react';
import { Button, Notice, Spinner, cx, fieldClass, labelClass } from '@/components/ui';

const LEGAL_FORMS = ['freelancer', 'sole_trader', 'eood', 'ood', 'other'] as const;

function OrgFields({
  defaults,
  disabled,
}: {
  defaults?: { name?: string; legal_form?: string | null; eik?: string | null };
  disabled?: boolean;
}) {
  const { t } = useI18n();
  return (
    <div className="grid gap-4 sm:grid-cols-3">
      <label className={labelClass}>
        {t.settings.orgName}
        <input name="name" required maxLength={200} defaultValue={defaults?.name ?? ''} className={fieldClass} disabled={disabled} />
      </label>
      <label className={labelClass}>
        {t.settings.legalForm}
        <select name="legal_form" defaultValue={defaults?.legal_form ?? ''} className={cx(fieldClass, 'cursor-pointer')} disabled={disabled}>
          <option value="">—</option>
          {LEGAL_FORMS.map((f) => (
            <option key={f} value={f}>
              {t.settings.legalForms[f]}
            </option>
          ))}
        </select>
      </label>
      <label className={labelClass}>
        {t.settings.eik}
        <input
          name="eik"
          inputMode="numeric"
          pattern="[0-9]{9}([0-9]{4})?"
          defaultValue={defaults?.eik ?? ''}
          className={fieldClass}
          disabled={disabled}
        />
      </label>
    </div>
  );
}

function Feedback({ state, okText }: { state: SettingsState; okText: string }) {
  const { t } = useI18n();
  if (!state) return null;
  return state.ok ? (
    <p className="flex animate-pop items-center gap-1.5 text-sm font-semibold text-olive" role="status">
      <CheckCircle2 aria-hidden="true" className="h-5 w-5" /> {okText}
    </p>
  ) : (
    <Notice tone="danger" role="alert">
      {t.settings.errors[state.code]}
    </Notice>
  );
}

export function OrgEditForm({
  org,
  canEdit,
}: {
  org: { id: string; name: string; legal_form: string | null; eik: string | null; is_vat_registered: boolean; vat_registered_at: string | null };
  canEdit: boolean;
}) {
  const { t } = useI18n();
  const [state, action, pending] = useActionState<SettingsState, FormData>(updateOrganization, null);
  const [vatRegistered, setVatRegistered] = useState(org.is_vat_registered);

  return (
    <form action={action} className="space-y-5">
      <input type="hidden" name="id" value={org.id} />
      <OrgFields defaults={org} disabled={!canEdit || pending} />
      <div className="flex flex-wrap items-end gap-4">
        <label className="flex h-12 cursor-pointer items-center gap-3 rounded-2xl border border-line bg-white/50 px-4 transition-colors duration-300 hover:border-sage hover:bg-white/80">
          <span className="relative inline-flex">
            <input
              type="checkbox"
              name="is_vat_registered"
              checked={vatRegistered}
              onChange={(e) => setVatRegistered(e.target.checked)}
              disabled={!canEdit || pending}
              className="peer sr-only"
            />
            <span className="h-7 w-12 rounded-full bg-line transition-colors duration-300 peer-checked:bg-olive peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-olive" />
            <span className="absolute left-1 top-1 h-5 w-5 rounded-full bg-white shadow-soft transition-transform duration-300 ease-spring peer-checked:translate-x-5" />
          </span>
          <span className="text-sm font-semibold text-forest">{t.settings.isVatRegistered}</span>
        </label>
        {vatRegistered ? (
          <label className={labelClass}>
            {t.settings.vatRegisteredAt}
            <input
              type="date"
              name="vat_registered_at"
              defaultValue={org.vat_registered_at ?? ''}
              className={fieldClass}
              disabled={!canEdit || pending}
            />
          </label>
        ) : null}
      </div>
      <Feedback state={state} okText={t.settings.saved} />
      {canEdit ? (
        <Button type="submit" size="lg" disabled={pending}>
          {pending ? <Spinner /> : <Check aria-hidden="true" className="h-5 w-5" />}
          {pending ? t.common.saving : t.common.save}
        </Button>
      ) : (
        <p className="text-sm text-muted">{t.settings.ownerOnly}</p>
      )}
    </form>
  );
}

export function CreateOrgForm({ isGuest, limitReached, max }: { isGuest: boolean; limitReached: boolean; max: number }) {
  const { t } = useI18n();
  const { open } = useConversion();
  const [state, action, pending] = useActionState<SettingsState, FormData>(createOrganization, null);

  if (limitReached) {
    return isGuest ? (
      <div className="flex flex-wrap items-center gap-3 text-sm text-muted">
        {t.settings.guestLimit}
        <Button type="button" variant="secondary" onClick={() => open('add_organization')}>
          {t.common.createAccount}
        </Button>
      </div>
    ) : (
      <p className="text-sm text-muted">{fmt(t.settings.limitReached, { max })}</p>
    );
  }

  return (
    <form action={action} className="space-y-5">
      <OrgFields disabled={pending} />
      <Feedback state={state} okText={t.settings.created} />
      <Button type="submit" size="lg" variant="secondary" disabled={pending}>
        {pending ? <Spinner /> : <Plus aria-hidden="true" className="h-5 w-5" />}
        {pending ? t.common.saving : t.settings.create}
      </Button>
    </form>
  );
}

export function SwitchOrgButton({ id }: { id: string }) {
  const { t } = useI18n();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      disabled={pending}
      onClick={() =>
        startTransition(async () => {
          await switchOrganization(id);
          router.refresh();
        })
      }
    >
      {pending ? <Spinner /> : <ArrowLeftRight aria-hidden="true" className="h-4 w-4" />}
      {t.settings.switchTo}
    </Button>
  );
}
