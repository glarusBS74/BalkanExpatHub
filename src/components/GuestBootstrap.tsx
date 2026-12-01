'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';

// Влиза автоматично като гост (Supabase anonymous sign-in) при първо отваряне.
export function GuestBootstrap() {
  const router = useRouter();
  const started = useRef(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (started.current) return;
    started.current = true;

    const supabase = createClient();
    supabase.auth
      .signInAnonymously()
      .then(({ error }) => {
        if (error) {
          console.error(error);
          setError('Не успяхме да стартираме пробния режим. Провери дали "Anonymous sign-ins" е включено в Supabase.');
          return;
        }
        router.refresh();
      });
  }, [router]);

  return (
    <main className="flex min-h-screen items-center justify-center px-6">
      {error ? (
        <p className="max-w-md text-center text-sm text-red-700">{error}</p>
      ) : (
        <p className="text-slate-600">Подготвяме пробния ти достъп…</p>
      )}
    </main>
  );
}
