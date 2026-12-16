import Link from 'next/link';
import { getI18n } from '@/i18n/server';

export default async function NotFound() {
  const { t } = await getI18n();
  return (
    <main className="flex min-h-[60vh] flex-col items-center justify-center gap-3 px-6 text-center">
      <p className="text-4xl font-semibold text-slate-300">404</p>
      <p className="text-slate-700">{t.errorPage.notFound}</p>
      <Link href="/app" className="text-sm text-teal-700 hover:underline">
        {t.errorPage.home}
      </Link>
    </main>
  );
}
