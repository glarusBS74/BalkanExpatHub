'use client';

import { useCallback, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Turnstile } from '@/components/Turnstile';

// Влиза автоматично като гост при първо отваряне. Сесията се създава от
// сървъра (/api/auth/guest) след CAPTCHA (ако е включена) и лимит по IP.
export function GuestBootstrap() {
  const router = useRouter();
  const started = useRef(false);
  const [error, setError] = useState<string | null>(null);

  const start = useCallback(
    async (captchaToken: string | null) => {
      if (started.current) return;
      started.current = true;
      try {
        const res = await fetch('/api/auth/guest', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ captchaToken }),
        });
        if (!res.ok) {
          const code = (await res.json().catch(() => null))?.error?.code;
          setError(
            code === 'rate_limited'
              ? 'Твърде много нови сесии от тази мрежа. Опитай отново по-късно.'
              : code === 'captcha_failed'
                ? 'Проверката за сигурност не успя. Презареди страницата.'
                : 'Не успяхме да стартираме пробния режим. Опитай отново.',
          );
          started.current = false;
          return;
        }
        router.refresh();
      } catch {
        started.current = false;
        setError('Няма връзка със сървъра.');
      }
    },
    [router],
  );

  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-4 px-6">
      {error ? (
        <p className="max-w-md text-center text-sm text-red-700">{error}</p>
      ) : (
        <p className="text-slate-600">Подготвяме пробния ти достъп…</p>
      )}
      <Turnstile onToken={(t) => void start(t)} onError={() => setError('Проверката за сигурност не се зареди.')} />
    </main>
  );
}
