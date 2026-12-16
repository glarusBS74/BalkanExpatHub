import Link from 'next/link';
import { getI18n } from '@/i18n/server';
import { LanguageSwitcher } from '@/components/LanguageSwitcher';

export default async function HomePage() {
  const { t } = await getI18n();
  return (
    <main className="relative mx-auto flex min-h-screen max-w-3xl flex-col justify-center px-6">
      <div className="absolute right-6 top-6">
        <LanguageSwitcher />
      </div>
      <h1 className="text-4xl font-semibold tracking-tight text-slate-900">{t.landing.title}</h1>
      <p className="mt-4 text-lg text-slate-600">{t.landing.subtitle}</p>
      <div className="mt-8 flex flex-wrap gap-3">
        <Link href="/app" className="rounded-lg bg-teal-700 px-5 py-3 font-medium text-white hover:bg-teal-800">
          {t.landing.cta}
        </Link>
      </div>
      <p className="mt-3 text-sm text-slate-500">{t.landing.perks}</p>
    </main>
  );
}
