'use client';

import { useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { useI18n } from '@/i18n/client';
import { switchOrganization } from '@/app/app/settings/actions';

export interface OrgOption {
  id: string;
  name: string;
  role: 'owner' | 'accountant' | 'viewer';
}

// Превключване между бизнес профили (собствени и клиентски — за счетоводители).
export function OrgSwitcher({ orgs, currentId }: { orgs: OrgOption[]; currentId: string | null }) {
  const { t } = useI18n();
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  if (orgs.length <= 1) {
    const only = orgs[0];
    return only ? <span className="max-w-[12rem] truncate text-sm text-slate-600">{only.name}</span> : null;
  }

  return (
    <label className="inline-flex items-center gap-1 text-sm">
      <span className="sr-only">{t.nav.organization}</span>
      <select
        value={currentId ?? ''}
        disabled={pending}
        onChange={(e) => {
          const id = e.target.value;
          startTransition(async () => {
            await switchOrganization(id);
            router.refresh();
          });
        }}
        className="max-w-[14rem] rounded-md border border-slate-300 bg-white py-1 pl-2 pr-7 text-sm focus:border-teal-600 focus:outline-none disabled:opacity-60"
        aria-label={t.nav.organization}
      >
        {orgs.map((o) => (
          <option key={o.id} value={o.id}>
            {o.name}
            {o.role !== 'owner' ? ` (${t.settings.roles[o.role]})` : ''}
          </option>
        ))}
      </select>
    </label>
  );
}
