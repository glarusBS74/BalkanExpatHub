'use client';

import { useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Building2, ChevronDown } from 'lucide-react';
import { useI18n } from '@/i18n/client';
import { switchOrganization } from '@/app/app/settings/actions';
import { cx } from '@/components/ui';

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
  const current = orgs.find((o) => o.id === currentId) ?? orgs[0];
  if (!current) return null;

  const chip =
    'group relative inline-flex h-11 max-w-[15rem] items-center gap-2 rounded-2xl border border-line bg-paper/80 pl-3 text-sm font-semibold text-forest';

  if (orgs.length <= 1) {
    return (
      <span className={cx(chip, 'pr-3')} title={current.name}>
        <Building2 aria-hidden="true" className="h-[18px] w-[18px] shrink-0 text-olive" strokeWidth={1.9} />
        <span className="truncate">{current.name}</span>
      </span>
    );
  }

  return (
    <label
      className={cx(
        chip,
        'cursor-pointer pr-2 transition-all duration-300 ease-out-soft hover:border-sage hover:bg-white hover:shadow-soft',
        pending && 'opacity-70',
      )}
    >
      <Building2 aria-hidden="true" className="h-[18px] w-[18px] shrink-0 text-olive" strokeWidth={1.9} />
      <span className="sr-only">{t.nav.organization}</span>
      <select
        value={current.id}
        disabled={pending}
        onChange={(e) => {
          const id = e.target.value;
          startTransition(async () => {
            await switchOrganization(id);
            router.refresh();
          });
        }}
        className="min-w-0 cursor-pointer appearance-none truncate bg-transparent py-2 pr-6 font-semibold focus:outline-none"
        aria-label={t.nav.organization}
      >
        {orgs.map((o) => (
          <option key={o.id} value={o.id}>
            {o.name}
            {o.role !== 'owner' ? ` (${t.settings.roles[o.role]})` : ''}
          </option>
        ))}
      </select>
      <ChevronDown aria-hidden="true" className="pointer-events-none absolute right-2.5 h-4 w-4 text-muted transition-transform duration-300 group-hover:translate-y-0.5" />
    </label>
  );
}
