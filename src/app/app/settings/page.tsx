import type { Metadata } from 'next';
import { getSessionUser, getSupabase } from '@/lib/session.server';
import { getCurrentOrganization, listOrganizations } from '@/lib/org.server';
import { getI18n } from '@/i18n/server';
import { fmt } from '@/i18n/format';
import { LanguageSwitcher } from '@/components/LanguageSwitcher';
import { CreateOrgForm, OrgEditForm, SwitchOrgButton } from '@/components/OrgSettingsForms';
import { Building2, Globe2 } from 'lucide-react';
import { Badge, Card, CardTitle, PageHeader } from '@/components/ui';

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
  return (
    <>
      <PageHeader title={t.settings.title} />

      <Card>
        <CardTitle className="flex items-center gap-2">
          <Globe2 aria-hidden="true" className="h-5 w-5 text-olive" strokeWidth={1.9} /> {t.settings.languageTitle}
        </CardTitle>
        <p className="mt-1 text-sm text-muted">{t.settings.languageHint}</p>
        <div className="mt-4">
          <LanguageSwitcher />
        </div>
      </Card>

      {current ? (
        <Card>
          <CardTitle>
            {t.settings.orgTitle}: <span className="text-olive">{current.name}</span>
          </CardTitle>
          <div className="mt-5">
            <OrgEditForm key={current.id} org={current} canEdit={current.role === 'owner'} />
          </div>
        </Card>
      ) : null}

      <Card>
        <div className="flex items-center justify-between gap-2">
          <CardTitle>{t.settings.profilesTitle}</CardTitle>
          <Badge tone="neutral">{fmt(t.settings.profilesCount, { n: owned, max })}</Badge>
        </div>
        <ul className="mt-4 space-y-2">
          {orgs.map((o) => (
            <li
              key={o.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-white/50 px-4 py-3 transition-colors duration-300 hover:border-sage hover:bg-white/80"
            >
              <span className="flex min-w-0 items-center gap-3">
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-sage-soft text-olive">
                  <Building2 aria-hidden="true" className="h-5 w-5" strokeWidth={1.8} />
                </span>
                <span className="min-w-0">
                  <span className="block truncate font-semibold text-ink">{o.name}</span>
                  <span className="block text-xs text-muted">
                    {t.settings.roles[o.role]}
                    {o.legal_form ? ` · ${t.settings.legalForms[o.legal_form] ?? o.legal_form}` : ''}
                  </span>
                </span>
              </span>
              {o.id === current?.id ? <Badge>{t.settings.current}</Badge> : <SwitchOrgButton id={o.id} />}
            </li>
          ))}
        </ul>

        <h3 className="mt-7 font-display text-base font-semibold text-forest">{t.settings.createTitle}</h3>
        <div className="mt-3">
          <CreateOrgForm isGuest={user.isAnonymous} limitReached={owned >= max} max={max} />
        </div>
      </Card>
    </>
  );
}
