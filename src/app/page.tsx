import { FileText, Gauge, ShieldCheck } from 'lucide-react';
import { getI18n } from '@/i18n/server';
import { LanguageSwitcher } from '@/components/LanguageSwitcher';
import { ArrowRight, ButtonLink, Card, Logo } from '@/components/ui';

const ICONS = [Gauge, FileText, ShieldCheck];

export default async function HomePage() {
  const { t } = await getI18n();
  return (
    <main className="relative mx-auto flex min-h-screen max-w-5xl flex-col px-6 py-6">
      <header className="flex items-center justify-between gap-4">
        <Logo href="/" />
        <LanguageSwitcher />
      </header>

      <section className="stagger flex flex-1 flex-col justify-center py-16 sm:py-24">
        <p className="inline-flex w-fit items-center gap-2 rounded-full border border-line bg-paper/80 px-4 py-1.5 text-sm font-semibold text-olive">
          <span className="h-2 w-2 animate-pulse rounded-full bg-olive" aria-hidden="true" />
          {t.landing.perks}
        </p>
        <h1 className="mt-6 max-w-3xl font-display text-4xl font-semibold leading-tight text-forest sm:text-6xl">
          {t.landing.title}
        </h1>
        <p className="mt-5 max-w-2xl text-lg leading-relaxed text-muted sm:text-xl">{t.landing.subtitle}</p>
        <div className="mt-10 flex flex-wrap gap-3">
          <ButtonLink href="/app" size="lg" className="px-8">
            {t.landing.cta}
            <ArrowRight />
          </ButtonLink>
          <ButtonLink href="#features" size="lg" variant="secondary">
            {t.landing.secondary}
          </ButtonLink>
        </div>
      </section>

      <section id="features" className="stagger grid scroll-mt-8 gap-4 pb-16 sm:grid-cols-3">
        {t.landing.features.map((f, i) => {
          const Icon = ICONS[i] ?? Gauge;
          return (
            <Card key={f.title} as="article" interactive className="group">
              <span className="grid h-12 w-12 place-items-center rounded-2xl bg-sage-soft text-olive transition-transform duration-500 ease-spring group-hover:-rotate-6 group-hover:scale-110">
                <Icon aria-hidden="true" className="h-6 w-6" strokeWidth={1.8} />
              </span>
              <h2 className="mt-4 font-display text-lg font-semibold text-forest">{f.title}</h2>
              <p className="mt-1.5 text-sm leading-relaxed text-muted">{f.text}</p>
            </Card>
          );
        })}
      </section>
    </main>
  );
}
