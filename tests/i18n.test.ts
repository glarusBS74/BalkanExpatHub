import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LOCALES, matchAcceptLanguage } from '../src/i18n/config.ts';
import { fmt, formatMoney, plural } from '../src/i18n/format.ts';
import bg from '../src/i18n/dictionaries/bg.ts';
import en from '../src/i18n/dictionaries/en.ts';
import ru from '../src/i18n/dictionaries/ru.ts';
import de from '../src/i18n/dictionaries/de.ts';

const dicts = { bg, en, ru, de } as Record<string, unknown>;

// Обхожда речника и връща { 'път.до.ключ': 'текст' }.
function flatten(obj: unknown, prefix = ''): Record<string, string> {
  const out: Record<string, string> = {};
  if (typeof obj === 'string') out[prefix] = obj;
  else if (Array.isArray(obj)) obj.forEach((v, i) => Object.assign(out, flatten(v, `${prefix}[${i}]`)));
  else if (obj && typeof obj === 'object') {
    for (const [k, v] of Object.entries(obj)) Object.assign(out, flatten(v, prefix ? `${prefix}.${k}` : k));
  }
  return out;
}

const placeholders = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(',');

const base = flatten(bg);

for (const locale of LOCALES) {
  test(`${locale}: same keys as bg, no empty strings, same placeholders`, () => {
    const flat = flatten(dicts[locale]);
    for (const [key, text] of Object.entries(base)) {
      // множествените форми (few/many) са специфични за езика → проверява се само one/other
      if (/\.(few|many)$/.test(key)) continue;
      assert.ok(key in flat, `${locale}: missing ${key}`);
      assert.ok(flat[key].trim().length > 0, `${locale}: empty ${key}`);
      assert.equal(placeholders(flat[key]), placeholders(text), `${locale}: placeholders differ in ${key}`);
    }
  });
}

test('Accept-Language matching', () => {
  assert.equal(matchAcceptLanguage('de-DE,de;q=0.9,en;q=0.8'), 'de');
  assert.equal(matchAcceptLanguage('fr-FR,ru;q=0.5'), 'ru');
  assert.equal(matchAcceptLanguage('fr-FR,es;q=0.5'), 'en');
  assert.equal(matchAcceptLanguage(null), 'en');
  assert.equal(matchAcceptLanguage('bg;q=0.2, en;q=0.9'), 'en');
});

test('Russian plural forms', () => {
  const f = ru.trial.days;
  assert.equal(plural('ru', 1, f), '1 день');
  assert.equal(plural('ru', 3, f), '3 дня');
  assert.equal(plural('ru', 5, f), '5 дней');
  assert.equal(plural('ru', 21, f), '21 день');
  assert.equal(plural('bg', 1, bg.trial.days), '1 ден');
  assert.equal(plural('de', 2, de.trial.days), '2 Tage');
});

test('placeholder formatting and currency per locale', () => {
  assert.equal(fmt('{a} of {b}', { a: 1, b: 3 }), '1 of 3');
  assert.equal(fmt('keep {missing}', {}), 'keep {missing}');
  assert.match(formatMoney(1234.5, 'EUR', 'de'), /1\.234,50\s€/);
  assert.match(formatMoney(1234.5, 'EUR', 'en'), /€1,234\.50/);
});
