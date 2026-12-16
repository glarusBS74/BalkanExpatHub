'use client';

import { useActionState, useEffect } from 'react';
import { reviewDraft, type ReviewState } from '@/app/app/ai/actions';
import { useConversion } from '@/components/ConversionModal';
import { EntryFields, type EntryDefaults } from '@/components/EntryFields';
import { useI18n } from '@/i18n/client';
import { fmt } from '@/i18n/format';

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

export function AiDraftReview({ draft, readOnly }: { draft: AiDraftView; readOnly: boolean }) {
  const { t } = useI18n();
  const r = t.ai.review;
  const { open } = useConversion();
  const [state, action, pending] = useActionState<ReviewState, FormData>(reviewDraft, null);
  const m = draft.meta;
  const pct = draft.confidence !== null ? Math.round(draft.confidence * 100) : null;
  const foreign = !['EUR', 'BGN'].includes(draft.originalCurrency);
  const docUrl = `/api/documents/${draft.id}`;

  useEffect(() => {
    if (state?.code === 'trial_expired') open('trial_expired');
  }, [state, open]);

  const input = 'w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none';
  const disabled = readOnly || pending;

  return (
    <section className="rounded-xl border-2 border-violet-300 bg-white p-5" data-testid="ai-draft-review">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-base font-semibold text-slate-900">{r.title}</h2>
          <p className="text-xs text-slate-500">
            {r.kinds[m.document_kind ?? 'other'] ?? r.kinds.other}
            {m.file?.name ? ` · ${m.file.name}` : ''} · {draft.model ?? 'AI'}
          </p>
        </div>
        {pct !== null ? (
          <span
            className={`rounded-full px-2 py-0.5 text-xs font-medium ${
              pct >= 85 ? 'bg-teal-50 text-teal-800' : pct >= 60 ? 'bg-yellow-50 text-yellow-800' : 'bg-red-50 text-red-800'
            }`}
          >
            {fmt(r.confidence, { pct })}
          </span>
        ) : null}
      </div>

      <div className={`mt-4 grid gap-4 ${draft.hasFile ? 'lg:grid-cols-2' : ''}`}>
        {draft.hasFile ? (
          <div className="rounded-lg border border-slate-200">
            <div className="flex items-center justify-between px-3 py-2 text-sm font-medium text-slate-700">
              {r.original}
              <a href={docUrl} target="_blank" rel="noopener" className="text-xs text-teal-700 hover:underline">
                {r.openNew}
              </a>
            </div>
            {m.file?.media_type === 'application/pdf' ? (
              <iframe src={docUrl} title={r.original} className="h-[560px] w-full rounded-b-lg" loading="lazy" />
            ) : (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={docUrl} alt={r.original} className="max-h-[560px] w-full rounded-b-lg object-contain" loading="lazy" />
            )}
          </div>
        ) : null}

        <div>
          <div className="rounded-lg bg-violet-50 p-3 text-sm text-violet-950">
            <p>
              <span className="font-medium">{r.suggestedCategory}</span> {m.suggested_category ?? '—'}
              {m.suggested_account ? (
                <>
                  {' '}
                  · <span className="font-medium">{r.account}</span> {m.suggested_account}
                </>
              ) : null}
            </p>
            {m.vat_comment ? (
              <p className="mt-1">
                <span className="font-medium">{r.vat}</span> {m.vat_comment}{' '}
                {m.vat_amount != null
                  ? fmt(r.vatInDoc, { amount: m.vat_amount, rate: m.vat_rate_percent != null ? `, ${m.vat_rate_percent}%` : '' })
                  : ''}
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
                {fmt(r.foreignCurrency, { currency: draft.originalCurrency, amount: draft.amountOriginal ?? '—' })}
              </p>
            ) : null}
          </div>

          <form action={action} className="mt-4 space-y-3">
            <input type="hidden" name="id" value={draft.id} />
            <EntryFields defaults={draft.defaults} disabled={disabled} />
            <div className="grid gap-2 sm:grid-cols-2">
              <label className="text-xs text-slate-600">
                {r.category}
                <input name="category" defaultValue={m.suggested_category ?? ''} className={input} disabled={disabled} />
              </label>
              <label className="text-xs text-slate-600">
                {r.accountField}
                <input name="account" defaultValue={m.suggested_account ?? ''} className={input} disabled={disabled} />
              </label>
            </div>
            <label className="block text-xs text-slate-600">
              {r.reason}
              <input name="reason" maxLength={500} className={input} disabled={disabled} />
            </label>

            {state && !state.ok ? (
              <p className="text-sm text-red-700" role="alert">
                {r.errors[state.code]}
              </p>
            ) : null}

            <div className="flex flex-wrap gap-2">
              <button
                type="submit"
                name="decision"
                value="confirm"
                disabled={disabled}
                className="rounded-lg bg-teal-700 px-4 py-2 text-sm font-medium text-white hover:bg-teal-800 disabled:opacity-50"
              >
                {pending ? t.common.saving : r.confirm}
              </button>
              <button
                type="submit"
                name="decision"
                value="reject"
                formNoValidate
                disabled={disabled}
                className="rounded-lg border border-red-300 px-4 py-2 text-sm font-medium text-red-700 hover:bg-red-50 disabled:opacity-50"
              >
                {r.reject}
              </button>
            </div>
            <p className="text-xs text-slate-500">{r.afterNote}</p>
          </form>
        </div>
      </div>
    </section>
  );
}
