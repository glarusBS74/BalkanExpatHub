'use client';

import { useCallback, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Turnstile } from '@/components/Turnstile';
import { LanguageSwitcher } from '@/components/LanguageSwitcher';
import { useI18n } from '@/i18n/client';

// Влиза автоматично като гост при първо отваряне. Сесията се създава от
// сървъра (/api/auth/guest) след CAPTCHA (ако е включена) и лимит по IP.
export function GuestBootstrap() {
  const { t, locale } = useI18n();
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
            code === 'rate_limited' ? t.guest.rateLimited : code === 'captcha_failed' ? t.guest.captchaFailed : t.guest.failed,
          );
          started.current = false;
          return;
        }
        router.refresh();
      } catch {
        started.current = false;
        setError(t.common.networkError);
      }
    },
    [router, t],
  );

  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-4 px-6">
      <LanguageSwitcher className="absolute right-4 top-4" />
      {error ? (
        <p className="max-w-md text-center text-sm text-red-700" role="alert">
          {error}
        </p>
      ) : (
        <p className="flex items-center gap-2 text-slate-600" role="status">
          <span className="h-4 w-4 animate-spin rounded-full border-2 border-teal-600 border-t-transparent" aria-hidden="true" />
          {t.guest.preparing}
        </p>
      )}
      <Turnstile language={locale} onToken={(token) => void start(token)} onError={() => setError(t.guest.captchaLoad)} />
    </main>
  );
}
