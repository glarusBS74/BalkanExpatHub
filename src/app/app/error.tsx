'use client';

import { useEffect } from 'react';
import { useI18n } from '@/i18n/client';

// Грешка в една страница не „чупи“ цялото приложение — навигацията остава.
export default function AppError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const { t } = useI18n();
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div className="rounded-xl border border-red-200 bg-red-50 p-6 text-sm text-red-900" role="alert">
      <h2 className="text-base font-semibold">{t.errorPage.title}</h2>
      <p className="mt-1">{t.errorPage.text}</p>
      <button
        onClick={reset}
        className="mt-4 rounded-lg bg-red-700 px-4 py-2 text-sm font-medium text-white hover:bg-red-800"
      >
        {t.errorPage.retry}
      </button>
    </div>
  );
}
