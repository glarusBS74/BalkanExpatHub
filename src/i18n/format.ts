import { INTL_LOCALE, type Locale } from './config.ts';

// Помощни функции за речниците — без зависимости, работят и на сървъра, и в браузъра.

/** Множествено число според правилата на езика (руският има one/few/many). */
export type PluralForms = { one: string; other: string; few?: string; many?: string };

/** Заменя {name} в шаблона. */
export function fmt(template: string, vars: Record<string, string | number> = {}): string {
  return template.replace(/\{(\w+)\}/g, (m, key: string) => (key in vars ? String(vars[key]) : m));
}

export function plural(locale: Locale, n: number, forms: PluralForms, vars: Record<string, string | number> = {}): string {
  const rule = new Intl.PluralRules(INTL_LOCALE[locale]).select(n) as keyof PluralForms;
  const template = forms[rule] ?? forms.other;
  return fmt(template, { n, ...vars });
}

export function formatMoney(value: number, currency: 'EUR' | 'BGN', locale: Locale): string {
  return new Intl.NumberFormat(INTL_LOCALE[locale], {
    style: 'currency',
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);
}

export function formatNumber(value: number, locale: Locale, maxFractionDigits = 2): string {
  return new Intl.NumberFormat(INTL_LOCALE[locale], { maximumFractionDigits: maxFractionDigits }).format(value);
}

/** YYYY-MM-DD → дата според езика (без часови зони). */
export function formatDate(iso: string | null | undefined, locale: Locale): string {
  if (!iso) return '—';
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  return new Intl.DateTimeFormat(INTL_LOCALE[locale], { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'UTC' }).format(
    new Date(Date.UTC(y, m - 1, d)),
  );
}

export function formatDateTime(iso: string, locale: Locale): string {
  return new Intl.DateTimeFormat(INTL_LOCALE[locale], {
    dateStyle: 'short',
    timeStyle: 'short',
    timeZone: 'Europe/Sofia',
  }).format(new Date(iso));
}
