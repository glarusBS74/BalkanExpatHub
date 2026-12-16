import type { ReactNode } from 'react';
import { LogOut } from 'lucide-react';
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
import { Logo, buttonClass } from '@/components/ui';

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
      <header className="sticky top-0 z-30 border-b border-line/70 bg-cream/80 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
          <Logo />
          <div className="order-3 w-full lg:order-none lg:w-auto lg:flex-1">
            <AppNav />
          </div>
          <div className="ml-auto flex items-center gap-2">
            <OrgSwitcher
              orgs={orgs.map((o) => ({ id: o.id, name: o.name, role: o.role }))}
              currentId={current?.id ?? null}
            />
            <LanguageSwitcher />
            {user.isAnonymous ? null : (
              <form action="/auth/signout" method="post">
                <button className={buttonClass('quiet', 'md')} title={user.email ?? undefined} aria-label={t.common.signOut}>
                  <LogOut aria-hidden="true" className="h-[18px] w-[18px]" strokeWidth={1.9} />
                  <span className="hidden sm:inline">{t.common.signOut}</span>
                </button>
              </form>
            )}
          </div>
        </div>
      </header>

      <main className="stagger mx-auto max-w-6xl space-y-5 px-4 py-6 sm:py-8">
        {trial ? <TrialBanner trial={trial} /> : null}
        {children}
      </main>
    </ConversionProvider>
  );
}
