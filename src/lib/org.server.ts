import type { SupabaseClient } from '@supabase/supabase-js';

export interface CurrentOrganization {
  id: string;
  name: string;
  eik: string | null;
  is_vat_registered: boolean;
  vat_threshold_eur: number;
  vat_threshold_bgn: number;
  eur_bgn_rate: number;
  role: 'owner' | 'accountant' | 'viewer';
}

// Първата организация на потребителя (по-късно — избор при няколко).
export async function getCurrentOrganization(
  supabase: SupabaseClient,
  userId: string,
): Promise<CurrentOrganization | null> {
  const { data } = await supabase
    .from('organization_members')
    .select('role, organizations(id, name, eik, is_vat_registered, vat_threshold_eur, vat_threshold_bgn, eur_bgn_rate)')
    .eq('user_id', userId)
    .order('created_at', { ascending: true })
    .limit(1)
    .maybeSingle<{
      role: CurrentOrganization['role'];
      organizations: {
        id: string;
        name: string;
        eik: string | null;
        is_vat_registered: boolean;
        vat_threshold_eur: string;
        vat_threshold_bgn: string;
        eur_bgn_rate: string;
      } | null;
    }>();

  const o = data?.organizations;
  if (!o) return null;
  return {
    id: o.id,
    name: o.name,
    eik: o.eik,
    is_vat_registered: o.is_vat_registered,
    vat_threshold_eur: Number(o.vat_threshold_eur),
    vat_threshold_bgn: Number(o.vat_threshold_bgn),
    eur_bgn_rate: Number(o.eur_bgn_rate),
    role: data.role,
  };
}
