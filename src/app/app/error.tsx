'use client';

import { useEffect } from 'react';
import { RotateCcw } from 'lucide-react';
import { useI18n } from '@/i18n/client';
import { Button, Card, LogoMark } from '@/components/ui';

// Грешка в една страница не „чупи“ цялото приложение — навигацията остава.
export default function AppError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const { t } = useI18n();
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <Card className="flex flex-col items-center py-12 text-center" role="alert">
      <LogoMark className="h-12 w-12 opacity-80" />
      <h2 className="mt-4 font-display text-xl font-semibold text-forest">{t.errorPage.title}</h2>
      <p className="mt-1 max-w-md text-sm text-muted">{t.errorPage.text}</p>
      <Button onClick={reset} size="lg" className="mt-6">
        <RotateCcw aria-hidden="true" className="h-5 w-5" />
        {t.errorPage.retry}
      </Button>
    </Card>
  );
}
