import Link from 'next/link';
import type { ReactNode } from 'react';
import { getSessionUser } from '@/lib/session.server';
import { getCurrentOrganization, listOrganizations } from '@/lib/org.server';
import { getCurrentTrial } from '@/lib/trial.server';
import { getI18n } from '@/i18n/server';
import { ConversionProvider } from '@/components/ConversionModal';
import { GuestBootstrap } from '@/components/GuestBootstrap';
import { TrialBanner } from '@/components/TrialBanner';
import { AppNav } from '@/components/AppNav';
import { OrgSwitcher } from '@/components/OrgSwitcher';
import { LanguageSwitcher } from '@/components/LanguageSwitcher';

// Обща рамка за /app/*: зарежда се веднъж и остава при навигация между
// страниците (Next.js не я пререндерира) → бързо превключване.
export default async function AppLayout({ children }: { children: ReactNode }) {
  const user = await getSessionUser();
  if (!user) return <GuestBootstrap />;

  const [{ t }, trial, orgs, current] = await Promise.all([
    getI18n(),
    getCurrentTrial(),
    listOrganizations(),
    getCurrentOrganization(),
  ]);

  return (
    <ConversionProvider initialReason={trial?.status === 'trial_expired' ? 'trial_expired' : null}>
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2">
          <Link href="/app" className="font-semibold text-teal-800">
            BalkanExpatHub
          </Link>
          <div className="order-3 w-full sm:order-none sm:w-auto sm:flex-1">
            <AppNav />
          </div>
          <div className="ml-auto flex items-center gap-3">
            <OrgSwitcher
              orgs={orgs.map((o) => ({ id: o.id, name: o.name, role: o.role }))}
              currentId={current?.id ?? null}
            />
            <LanguageSwitcher />
            {user.isAnonymous ? null : (
              <form action="/auth/signout" method="post">
                <button className="text-sm text-slate-500 hover:text-slate-900" title={user.email ?? undefined}>
                  {t.common.signOut}
                </button>
              </form>
            )}
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-6xl space-y-4 px-4 py-4">
        {trial ? <TrialBanner trial={trial} /> : null}
        {children}
      </div>
    </ConversionProvider>
  );
}
