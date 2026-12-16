import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { Lora, Nunito } from 'next/font/google';
import { getI18n } from '@/i18n/server';
import { I18nProvider } from '@/i18n/client';
import { PointerGlow } from '@/components/PointerGlow';
import './globals.css';

// Шрифтовете се вграждат при build (без заявки към Google в браузъра, без
// „скачане“ на текста). И двата поддържат кирилица.
const nunito = Nunito({ subsets: ['latin', 'cyrillic'], variable: '--font-nunito', display: 'swap' });
const lora = Lora({ subsets: ['latin', 'cyrillic'], variable: '--font-lora', display: 'swap' });

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: { default: t.meta.title, template: `%s — ${t.meta.title}` }, description: t.meta.description };
}

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#637545',
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  const { locale, t } = await getI18n();
  return (
    <html lang={locale} className={`${nunito.variable} ${lora.variable}`}>
      <body className="min-h-screen antialiased">
        <I18nProvider locale={locale} dict={t}>
          {children}
        </I18nProvider>
        <PointerGlow />
      </body>
    </html>
  );
}
