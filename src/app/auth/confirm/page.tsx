// Страница за потвърждение от имейла. Токенът се изразходва чак при натискане
// на бутона (POST), за да не го "изядат" скенерите на линкове в пощата.

export const metadata = { title: 'Потвърждение — BalkanExpatHub' };

type Search = Promise<{ token_hash?: string; type?: string; g?: string; error?: string }>;

export default async function ConfirmPage({ searchParams }: { searchParams: Search }) {
  const { token_hash, type, g, error } = await searchParams;
  const valid = Boolean(token_hash && type);

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center px-6">
      <div className="rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
        <h1 className="text-xl font-semibold text-slate-900">Потвърди акаунта си</h1>
        {error ? (
          <p className="mt-3 text-sm text-red-700">
            Линкът е невалиден или изтекъл. Върни се в приложението и заяви нов.
          </p>
        ) : valid ? (
          <>
            <p className="mt-3 text-sm text-slate-600">
              Натисни бутона, за да завършиш регистрацията. Данните от пробния период ще бъдат запазени.
            </p>
            <form action="/auth/confirm/verify" method="post" className="mt-6">
              <input type="hidden" name="token_hash" value={token_hash} />
              <input type="hidden" name="type" value={type} />
              {g ? <input type="hidden" name="g" value={g} /> : null}
              <button
                type="submit"
                className="w-full rounded-lg bg-teal-700 px-4 py-2.5 font-medium text-white hover:bg-teal-800"
              >
                Потвърди и продължи
              </button>
            </form>
          </>
        ) : (
          <p className="mt-3 text-sm text-red-700">Липсват данни в линка.</p>
        )}
        <a href="/app" className="mt-6 inline-block text-sm text-teal-700 hover:underline">
          ← Към приложението
        </a>
      </div>
    </main>
  );
}
