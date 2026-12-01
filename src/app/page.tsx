import Link from 'next/link';

export default function HomePage() {
  return (
    <main className="mx-auto flex min-h-screen max-w-3xl flex-col justify-center px-6">
      <h1 className="text-4xl font-semibold tracking-tight text-slate-900">BalkanExpatHub</h1>
      <p className="mt-4 text-lg text-slate-600">
        Следи приходите, документите и ДДС прага от 51 130 € (100 000 лв.) — с AI помощник и достъп за твоя
        счетоводител.
      </p>
      <div className="mt-8 flex flex-wrap gap-3">
        <Link
          href="/app"
          className="rounded-lg bg-teal-700 px-5 py-3 font-medium text-white hover:bg-teal-800"
        >
          Пробвай без регистрация
        </Link>
      </div>
      <p className="mt-3 text-sm text-slate-500">14 дни безплатно · 3 AI анализа · до 10 записа · без карта</p>
    </main>
  );
}
