'use client';

import { useCallback, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { AlertTriangle } from 'lucide-react';
import { Turnstile } from '@/components/Turnstile';
import { LanguageSwitcher } from '@/components/LanguageSwitcher';
import { LogoMark } from '@/components/ui';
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
    <main className="relative flex min-h-screen flex-col items-center justify-center gap-6 px-6">
      <LanguageSwitcher className="absolute right-4 top-4" />
      <LogoMark className={`h-16 w-16 ${error ? '' : 'animate-sway'}`} />
      {error ? (
        <p className="flex max-w-md animate-pop items-start gap-2 rounded-2xl bg-brick-soft px-5 py-4 text-center text-sm text-brick" role="alert">
          <AlertTriangle aria-hidden="true" className="h-5 w-5 shrink-0" /> {error}
        </p>
      ) : (
        <div className="flex flex-col items-center gap-4" role="status">
          <p className="font-display text-lg text-forest">{t.guest.preparing}</p>
          <span className="flex gap-1.5" aria-hidden="true">
            {[0, 1, 2].map((i) => (
              <span key={i} className="h-2 w-2 animate-bounce rounded-full bg-olive" style={{ animationDelay: `${i * 140}ms` }} />
            ))}
          </span>
        </div>
      )}
      <Turnstile language={locale} onToken={(token) => void start(token)} onError={() => setError(t.guest.captchaLoad)} />
    </main>
  );
}
