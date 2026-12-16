import { cache } from 'react';
import { cookies } from 'next/headers';
import { getSessionUser, getSupabase } from '@/lib/session.server';
import { getI18n } from '@/i18n/server';

export const ORG_COOKIE = 'org';

export type MemberRole = 'owner' | 'accountant' | 'viewer';

export interface CurrentOrganization {
  id: string;
  name: string;
  legal_form: string | null;
  eik: string | null;
  is_vat_registered: boolean;
  vat_registered_at: string | null;
  vat_threshold_eur: number;
  vat_threshold_bgn: number;
  eur_bgn_rate: number;
  owner_id: string;
  role: MemberRole;
}

interface MembershipRow {
  role: MemberRole;
  organizations: {
    id: string;
    name: string;
    legal_form: string | null;
    eik: string | null;
    is_vat_registered: boolean;
    vat_registered_at: string | null;
    vat_threshold_eur: string;
    vat_threshold_bgn: string;
    eur_bgn_rate: string;
    owner_id: string;
  } | null;
}

const SELECT =
  'role, created_at, organizations(id, name, legal_form, eik, is_vat_registered, vat_registered_at, vat_threshold_eur, vat_threshold_bgn, eur_bgn_rate, owner_id)';

function toOrg(row: MembershipRow): CurrentOrganization | null {
  const o = row.organizations;
  if (!o) return null;
  return {
    id: o.id,
    name: o.name,
    legal_form: o.legal_form,
    eik: o.eik,
    is_vat_registered: o.is_vat_registered,
    vat_registered_at: o.vat_registered_at,
    vat_threshold_eur: Number(o.vat_threshold_eur),
    vat_threshold_bgn: Number(o.vat_threshold_bgn),
    eur_bgn_rate: Number(o.eur_bgn_rate),
    owner_id: o.owner_id,
    role: row.role,
  };
}

/** Всички бизнес профили, до които потребителят има достъп (собствени + като счетоводител/наблюдател). */
export const listOrganizations = cache(async (): Promise<CurrentOrganization[]> => {
  const user = await getSessionUser();
  if (!user) return [];
  const supabase = await getSupabase();
  const query = () =>
    supabase
      .from('organization_members')
      .select(SELECT)
      .eq('user_id', user.id)
      .order('created_at', { ascending: true })
      .returns<MembershipRow[]>();

  let { data } = await query();
  if (!data || data.length === 0) {
    // Резервен вариант: нов потребител без бизнес профил (обикновено профилът
    // се създава още при стартиране на гост сесията или при потвърждение).
    const { t } = await getI18n();
    const { error } = await supabase.from('organizations').insert({ owner_id: user.id, name: t.settings.defaultOrgName });
    if (error) console.error('first organization insert failed', error.message);
    else ({ data } = await query());
  }
  return (data ?? []).map(toOrg).filter((o): o is CurrentOrganization => o !== null);
});

/** Избраният бизнес профил (бисквитка `org`), иначе първият. */
export const getCurrentOrganization = cache(async (): Promise<CurrentOrganization | null> => {
  const orgs = await listOrganizations();
  if (orgs.length === 0) return null;
  const selected = (await cookies()).get(ORG_COOKIE)?.value;
  return orgs.find((o) => o.id === selected) ?? orgs[0];
});
