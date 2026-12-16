import { getI18n } from '@/i18n/server';
import { ArrowRight, ButtonLink, LogoMark } from '@/components/ui';

export default async function NotFound() {
  const { t } = await getI18n();
  return (
    <main className="flex min-h-[70vh] flex-col items-center justify-center gap-4 px-6 text-center">
      <LogoMark className="h-14 w-14 animate-sway" />
      <p className="font-display text-6xl font-semibold text-sage">404</p>
      <p className="text-lg text-forest">{t.errorPage.notFound}</p>
      <ButtonLink href="/app" size="lg" className="group/link">
        {t.errorPage.home}
        <ArrowRight />
      </ButtonLink>
    </main>
  );
}
