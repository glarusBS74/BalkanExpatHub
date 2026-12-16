import type { Metadata } from 'next';
import { getI18n } from '@/i18n/server';
import { LanguageSwitcher } from '@/components/LanguageSwitcher';

// Страница за потвърждение от имейла. Токенът се изразходва чак при натискане
// на бутона (POST), за да не го "изядат" скенерите на линкове в пощата.

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t.confirm.title };
}

type Search = Promise<{ token_hash?: string; type?: string; g?: string; error?: string }>;

export default async function ConfirmPage({ searchParams }: { searchParams: Search }) {
  const [{ token_hash, type, g, error }, { t }] = await Promise.all([searchParams, getI18n()]);
  const valid = Boolean(token_hash && type);

  return (
    <main className="relative mx-auto flex min-h-screen max-w-md flex-col justify-center px-6">
      <div className="absolute right-6 top-6">
        <LanguageSwitcher />
      </div>
      <div className="rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
        <h1 className="text-xl font-semibold text-slate-900">{t.confirm.title}</h1>
        {error ? (
          <p className="mt-3 text-sm text-red-700">{t.confirm.invalid}</p>
        ) : valid ? (
          <>
            <p className="mt-3 text-sm text-slate-600">{t.confirm.text}</p>
            <form action="/auth/confirm/verify" method="post" className="mt-6">
              <input type="hidden" name="token_hash" value={token_hash} />
              <input type="hidden" name="type" value={type} />
              {g ? <input type="hidden" name="g" value={g} /> : null}
              <button type="submit" className="w-full rounded-lg bg-teal-700 px-4 py-2.5 font-medium text-white hover:bg-teal-800">
                {t.confirm.button}
              </button>
            </form>
          </>
        ) : (
          <p className="mt-3 text-sm text-red-700">{t.confirm.missing}</p>
        )}
        <a href="/app" className="mt-6 inline-block text-sm text-teal-700 hover:underline">
          {t.confirm.back}
        </a>
      </div>
    </main>
  );
}
