'use server';

import { cookies } from 'next/headers';
import { revalidatePath } from 'next/cache';
import { ORG_COOKIE, listOrganizations } from '@/lib/org.server';
import { getSessionUser, getSupabase } from '@/lib/session.server';

export type SettingsErrorCode =
  | 'invalid_name'
  | 'invalid_eik'
  | 'invalid_date'
  | 'organization_limit_reached'
  | 'not_allowed'
  | 'failed';

export type SettingsState = { ok: true } | { ok: false; code: SettingsErrorCode } | null;

const LEGAL_FORMS = ['freelancer', 'sole_trader', 'eood', 'ood', 'other'];
const EIK_RE = /^[0-9]{9}([0-9]{4})?$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function parseOrgForm(fd: FormData):
  | { ok: true; value: { name: string; legal_form: string | null; eik: string | null } }
  | { ok: false; code: SettingsErrorCode } {
  const name = String(fd.get('name') ?? '').trim();
  const legalForm = String(fd.get('legal_form') ?? '');
  const eik = String(fd.get('eik') ?? '').replace(/\s/g, '');
  if (name.length < 1 || name.length > 200) return { ok: false, code: 'invalid_name' };
  if (eik && !EIK_RE.test(eik)) return { ok: false, code: 'invalid_eik' };
  return {
    ok: true,
    value: { name, legal_form: LEGAL_FORMS.includes(legalForm) ? legalForm : null, eik: eik || null },
  };
}

async function setOrgCookie(id: string) {
  (await cookies()).set(ORG_COOKIE, id, { path: '/', maxAge: 60 * 60 * 24 * 365, sameSite: 'lax', httpOnly: true });
}

/** Превключва текущия бизнес профил (само такъв, до който потребителят има достъп). */
export async function switchOrganization(id: string): Promise<void> {
  const orgs = await listOrganizations();
  if (!orgs.some((o) => o.id === id)) return;
  await setOrgCookie(id);
  revalidatePath('/app', 'layout');
}

/** Редакция на текущия бизнес профил (RLS: само собственикът). */
export async function updateOrganization(_prev: SettingsState, fd: FormData): Promise<SettingsState> {
  const user = await getSessionUser();
  if (!user) return { ok: false, code: 'not_allowed' };

  const id = String(fd.get('id') ?? '');
  const parsed = parseOrgForm(fd);
  if (!parsed.ok) return parsed;

  const isVatRegistered = fd.get('is_vat_registered') === 'on';
  const vatDate = String(fd.get('vat_registered_at') ?? '');
  if (isVatRegistered && vatDate && !DATE_RE.test(vatDate)) return { ok: false, code: 'invalid_date' };

  const supabase = await getSupabase();
  const { data, error } = await supabase
    .from('organizations')
    .update({
      ...parsed.value,
      is_vat_registered: isVatRegistered,
      vat_registered_at: isVatRegistered && vatDate ? vatDate : null,
    })
    .eq('id', id)
    .select('id');

  if (error) {
    console.error('updateOrganization failed', error.message);
    return { ok: false, code: error.code === '42501' ? 'not_allowed' : 'failed' };
  }
  if (!data || data.length === 0) return { ok: false, code: 'not_allowed' };

  revalidatePath('/app', 'layout');
  return { ok: true };
}

/** Нов бизнес профил (лимитът — гост 1 / регистриран 2 — се пази от базата). */
export async function createOrganization(_prev: SettingsState, fd: FormData): Promise<SettingsState> {
  const user = await getSessionUser();
  if (!user) return { ok: false, code: 'not_allowed' };

  const parsed = parseOrgForm(fd);
  if (!parsed.ok) return parsed;

  const supabase = await getSupabase();
  const { data, error } = await supabase
    .from('organizations')
    .insert({ owner_id: user.id, ...parsed.value })
    .select('id')
    .single<{ id: string }>();

  if (error || !data) {
    if (error?.message.includes('organization_limit_reached')) return { ok: false, code: 'organization_limit_reached' };
    console.error('createOrganization failed', error?.message);
    return { ok: false, code: error?.code === '42501' ? 'not_allowed' : 'failed' };
  }

  await setOrgCookie(data.id);
  revalidatePath('/app', 'layout');
  return { ok: true };
}
