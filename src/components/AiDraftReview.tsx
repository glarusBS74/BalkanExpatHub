'use client';

import { useActionState, useEffect } from 'react';
import { reviewDraft, type ReviewState } from '@/app/app/ai/actions';
import { useConversion } from '@/components/ConversionModal';
import { EntryFields, type EntryDefaults } from '@/components/EntryFields';

export interface AiDraftView {
  id: string;
  defaults: EntryDefaults;
  originalCurrency: string;
  amountOriginal: string | null;
  confidence: number | null;
  model: string | null;
  /** Има ли пазен оригинал (виж /api/documents/:id). */
  hasFile: boolean;
  meta: {
    document_kind?: string;
    suggested_category?: string;
    suggested_account?: string | null;
    vat_comment?: string;
    vat_amount?: number | null;
    vat_rate_percent?: number | null;
    warnings?: string[];
    file?: { name: string; media_type?: string } | null;
  };
}

const KIND_LABEL: Record<string, string> = {
  invoice: 'Фактура',
  receipt: 'Касова бележка',
  credit_note: 'Кредитно известие',
  proforma: 'Проформа',
  contract: 'Договор',
  bank_statement: 'Банково извлечение',
  other: 'Друг документ',
};

export function AiDraftReview({ draft, readOnly }: { draft: AiDraftView; readOnly: boolean }) {
  const { open } = useConversion();
  const [state, action, pending] = useActionState<ReviewState, FormData>(reviewDraft, null);
  const m = draft.meta;
  const pct = draft.confidence !== null ? Math.round(draft.confidence * 100) : null;
  const foreign = !['EUR', 'BGN'].includes(draft.originalCurrency);

  useEffect(() => {
    if (state?.code === 'trial_expired') open('trial_expired');
  }, [state, open]);

  const input = 'w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none';

  return (
    <section className="rounded-xl border-2 border-violet-300 bg-white p-5" data-testid="ai-draft-review">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-base font-semibold text-slate-900">Провери AI черновата</h2>
          <p className="text-xs text-slate-500">
            {KIND_LABEL[m.document_kind ?? 'other'] ?? 'Документ'}
            {m.file?.name ? ` · ${m.file.name}` : ''} · {draft.model ?? 'AI'}
          </p>
        </div>
        {pct !== null ? (
          <span
            className={`rounded-full px-2 py-0.5 text-xs font-medium ${
              pct >= 85 ? 'bg-teal-50 text-teal-800' : pct >= 60 ? 'bg-yellow-50 text-yellow-800' : 'bg-red-50 text-red-800'
            }`}
          >
            Увереност: {pct}%
          </span>
        ) : null}
      </div>

      {draft.hasFile ? (
        <details className="mt-3 rounded-lg border border-slate-200" open>
          <summary className="cursor-pointer px-3 py-2 text-sm font-medium text-slate-700">
            Оригинален документ{' '}
            <a href={`/api/documents/${draft.id}`} target="_blank" rel="noopener" className="ml-2 text-xs text-teal-700 hover:underline">
              отвори в нов раздел ↗
            </a>
          </summary>
          {m.file?.media_type === 'application/pdf' ? (
            <iframe src={`/api/documents/${draft.id}`} title="Оригинален документ" className="h-[480px] w-full rounded-b-lg" />
          ) : (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={`/api/documents/${draft.id}`} alt="Оригинален документ" className="max-h-[480px] w-full rounded-b-lg object-contain" loading="lazy" />
          )}
        </details>
      ) : null}

      <div className="mt-3 rounded-lg bg-violet-50 p-3 text-sm text-violet-950">
        <p>
          <span className="font-medium">Предложена категория:</span> {m.suggested_category ?? '—'}
          {m.suggested_account ? <> · <span className="font-medium">Сметка:</span> {m.suggested_account}</> : null}
        </p>
        {m.vat_comment ? (
          <p className="mt-1">
            <span className="font-medium">ДДС:</span> {m.vat_comment}
            {m.vat_amount != null ? ` (ДДС в документа: ${m.vat_amount}${m.vat_rate_percent != null ? `, ${m.vat_rate_percent}%` : ''})` : ''}
          </p>
        ) : null}
        {m.warnings && m.warnings.length > 0 ? (
          <ul className="mt-2 list-disc pl-5 text-xs text-amber-900">
            {m.warnings.map((w, i) => (
              <li key={i}>{w}</li>
            ))}
          </ul>
        ) : null}
        {foreign ? (
          <p className="mt-2 text-xs font-medium text-amber-900">
            Документът е в {draft.originalCurrency} ({draft.amountOriginal}). Въведи сумата в EUR или BGN по курса за
            датата на данъчното събитие.
          </p>
        ) : null}
      </div>

      <form action={action} className="mt-4 space-y-3">
        <input type="hidden" name="id" value={draft.id} />
        <EntryFields defaults={draft.defaults} disabled={readOnly || pending} />
        <div className="grid gap-2 sm:grid-cols-2">
          <label className="text-xs text-slate-600">
            Категория
            <input name="category" defaultValue={m.suggested_category ?? ''} className={input} disabled={readOnly || pending} />
          </label>
          <label className="text-xs text-slate-600">
            Счетоводна сметка (подсказка)
            <input name="account" defaultValue={m.suggested_account ?? ''} className={input} disabled={readOnly || pending} />
          </label>
        </div>
        <label className="block text-xs text-slate-600">
          Причина при отхвърляне (по желание)
          <input name="reason" maxLength={500} className={input} disabled={readOnly || pending} />
        </label>

        {state && !state.ok ? <p className="text-sm text-red-700">{state.message}</p> : null}

        <div className="flex flex-wrap gap-2">
          <button
            type="submit"
            name="decision"
            value="confirm"
            disabled={readOnly || pending}
            className="rounded-lg bg-teal-700 px-4 py-2 text-sm font-medium text-white hover:bg-teal-800 disabled:opacity-50"
          >
            {pending ? 'Запазване…' : '✓ Потвърди и добави'}
          </button>
          <button
            type="submit"
            name="decision"
            value="reject"
            formNoValidate
            disabled={readOnly || pending}
            className="rounded-lg border border-red-300 px-4 py-2 text-sm font-medium text-red-700 hover:bg-red-50 disabled:opacity-50"
          >
            ✕ Отхвърли черновата
          </button>
        </div>
        <p className="text-xs text-slate-500">
          След потвърждение записът влиза в оборота (ако е потвърден приход) и действието се записва в одита, заедно с
          полетата, които си коригирал(а).
        </p>
      </form>
    </section>
  );
}
