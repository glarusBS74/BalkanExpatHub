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

const LEGAL_FORMS = ['freelancer', 'sole_trader', 'eood', 'ood', 'other'] as const;
const input =
  'w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none disabled:bg-slate-100';

function OrgFields({
  defaults,
  disabled,
}: {
  defaults?: { name?: string; legal_form?: string | null; eik?: string | null };
  disabled?: boolean;
}) {
  const { t } = useI18n();
  return (
    <div className="grid gap-2 sm:grid-cols-3">
      <label className="text-xs text-slate-600">
        {t.settings.orgName}
        <input name="name" required maxLength={200} defaultValue={defaults?.name ?? ''} className={input} disabled={disabled} />
      </label>
      <label className="text-xs text-slate-600">
        {t.settings.legalForm}
        <select name="legal_form" defaultValue={defaults?.legal_form ?? ''} className={input} disabled={disabled}>
          <option value="">—</option>
          {LEGAL_FORMS.map((f) => (
            <option key={f} value={f}>
              {t.settings.legalForms[f]}
            </option>
          ))}
        </select>
      </label>
      <label className="text-xs text-slate-600">
        {t.settings.eik}
        <input
          name="eik"
          inputMode="numeric"
          pattern="[0-9]{9}([0-9]{4})?"
          defaultValue={defaults?.eik ?? ''}
          className={input}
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
    <p className="text-sm text-teal-700" role="status">
      {okText}
    </p>
  ) : (
    <p className="text-sm text-red-700" role="alert">
      {t.settings.errors[state.code]}
    </p>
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
    <form action={action} className="space-y-3">
      <input type="hidden" name="id" value={org.id} />
      <OrgFields defaults={org} disabled={!canEdit || pending} />
      <div className="flex flex-wrap items-end gap-4">
        <label className="inline-flex items-center gap-2 text-sm text-slate-700">
          <input
            type="checkbox"
            name="is_vat_registered"
            checked={vatRegistered}
            onChange={(e) => setVatRegistered(e.target.checked)}
            disabled={!canEdit || pending}
            className="h-4 w-4 accent-teal-700"
          />
          {t.settings.isVatRegistered}
        </label>
        {vatRegistered ? (
          <label className="text-xs text-slate-600">
            {t.settings.vatRegisteredAt}
            <input
              type="date"
              name="vat_registered_at"
              defaultValue={org.vat_registered_at ?? ''}
              className={input}
              disabled={!canEdit || pending}
            />
          </label>
        ) : null}
      </div>
      <Feedback state={state} okText={t.settings.saved} />
      {canEdit ? (
        <button
          type="submit"
          disabled={pending}
          className="rounded-lg bg-teal-700 px-4 py-2 text-sm font-medium text-white hover:bg-teal-800 disabled:opacity-50"
        >
          {pending ? t.common.saving : t.common.save}
        </button>
      ) : (
        <p className="text-xs text-slate-500">{t.settings.ownerOnly}</p>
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
      <div className="flex flex-wrap items-center gap-3 text-sm text-slate-600">
        {t.settings.guestLimit}
        <button
          type="button"
          onClick={() => open('add_organization')}
          className="rounded-lg border border-teal-700 px-3 py-1.5 text-sm font-medium text-teal-800 hover:bg-teal-50"
        >
          {t.common.createAccount}
        </button>
      </div>
    ) : (
      <p className="text-sm text-slate-600">{fmt(t.settings.limitReached, { max })}</p>
    );
  }

  return (
    <form action={action} className="space-y-3">
      <OrgFields disabled={pending} />
      <Feedback state={state} okText={t.settings.created} />
      <button
        type="submit"
        disabled={pending}
        className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-700 disabled:opacity-50"
      >
        {pending ? t.common.saving : t.settings.create}
      </button>
    </form>
  );
}

export function SwitchOrgButton({ id }: { id: string }) {
  const { t } = useI18n();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return (
    <button
      type="button"
      disabled={pending}
      onClick={() =>
        startTransition(async () => {
          await switchOrganization(id);
          router.refresh();
        })
      }
      className="text-sm text-teal-700 hover:underline disabled:opacity-50"
    >
      {t.settings.switchTo}
    </button>
  );
}
