import type { Metadata } from 'next';
import { AlertTriangle, ArrowLeft, MailCheck } from 'lucide-react';
import { getI18n } from '@/i18n/server';
import { LanguageSwitcher } from '@/components/LanguageSwitcher';
import { Button, ButtonLink, Card, Logo, Notice } from '@/components/ui';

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
    <main className="mx-auto flex min-h-screen max-w-md flex-col px-6 py-6">
      <header className="flex items-center justify-between gap-4">
        <Logo href="/" />
        <LanguageSwitcher />
      </header>
      <div className="flex flex-1 items-center">
        <Card className="w-full animate-pop p-8 sm:p-8">
          <span className="grid h-14 w-14 place-items-center rounded-2xl bg-sage-soft text-olive">
            <MailCheck aria-hidden="true" className="h-7 w-7" strokeWidth={1.8} />
          </span>
          <h1 className="mt-5 font-display text-2xl font-semibold text-forest">{t.confirm.title}</h1>
          {error || !valid ? (
            <Notice tone="danger" role="alert" className="mt-4" icon={<AlertTriangle aria-hidden="true" className="h-5 w-5" />}>
              {error ? t.confirm.invalid : t.confirm.missing}
            </Notice>
          ) : (
            <>
              <p className="mt-2 text-sm leading-relaxed text-muted">{t.confirm.text}</p>
              <form action="/auth/confirm/verify" method="post" className="mt-7">
                <input type="hidden" name="token_hash" value={token_hash} />
                <input type="hidden" name="type" value={type} />
                {g ? <input type="hidden" name="g" value={g} /> : null}
                <Button type="submit" size="lg" block>
                  {t.confirm.button}
                </Button>
              </form>
            </>
          )}
          <ButtonLink href="/app" variant="quiet" size="sm" className="mt-5">
            <ArrowLeft aria-hidden="true" className="h-4 w-4" />
            {t.confirm.back.replace('← ', '')}
          </ButtonLink>
        </Card>
      </div>
    </main>
  );
}
