import type { Metadata } from 'next';
import { getSessionUser, getSupabase } from '@/lib/session.server';
import { getCurrentOrganization, listOrganizations } from '@/lib/org.server';
import { getI18n } from '@/i18n/server';
import { fmt } from '@/i18n/format';
import { LanguageSwitcher } from '@/components/LanguageSwitcher';
import { CreateOrgForm, OrgEditForm, SwitchOrgButton } from '@/components/OrgSettingsForms';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t.settings.title };
}

export default async function SettingsPage() {
  const [user, orgs, current, { t }, supabase] = await Promise.all([
    getSessionUser(),
    listOrganizations(),
    getCurrentOrganization(),
    getI18n(),
    getSupabase(),
  ]);
  if (!user) return null;

  const { data: limit } = await supabase.rpc('organization_limit', { p_user: user.id });
  const max = typeof limit === 'number' ? limit : user.isAnonymous ? 1 : 2;
  const owned = orgs.filter((o) => o.owner_id === user.id).length;
  const card = 'rounded-xl border border-slate-200 bg-white p-5';

  return (
    <>
      <h1 className="text-xl font-semibold text-slate-900">{t.settings.title}</h1>

      <section className={card}>
        <h2 className="text-sm font-semibold text-slate-900">{t.settings.languageTitle}</h2>
        <p className="mt-1 text-xs text-slate-500">{t.settings.languageHint}</p>
        <div className="mt-3">
          <LanguageSwitcher />
        </div>
      </section>

      {current ? (
        <section className={card}>
          <h2 className="text-sm font-semibold text-slate-900">
            {t.settings.orgTitle}: {current.name}
          </h2>
          <div className="mt-3">
            <OrgEditForm key={current.id} org={current} canEdit={current.role === 'owner'} />
          </div>
        </section>
      ) : null}

      <section className={card}>
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-slate-900">{t.settings.profilesTitle}</h2>
          <span className="text-xs text-slate-500">{fmt(t.settings.profilesCount, { n: owned, max })}</span>
        </div>
        <ul className="mt-2 divide-y divide-slate-100 text-sm">
          {orgs.map((o) => (
            <li key={o.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <span>
                {o.name}
                <span className="ml-2 text-xs text-slate-500">
                  {t.settings.roles[o.role]}
                  {o.legal_form ? ` · ${t.settings.legalForms[o.legal_form] ?? o.legal_form}` : ''}
                </span>
              </span>
              {o.id === current?.id ? (
                <span className="rounded-full bg-teal-50 px-2 py-0.5 text-xs text-teal-800">{t.settings.current}</span>
              ) : (
                <SwitchOrgButton id={o.id} />
              )}
            </li>
          ))}
        </ul>

        <h3 className="mt-5 text-sm font-semibold text-slate-900">{t.settings.createTitle}</h3>
        <div className="mt-2">
          <CreateOrgForm isGuest={user.isAnonymous} limitReached={owned >= max} max={max} />
        </div>
      </section>
    </>
  );
}
