'use client';

import { useActionState, useEffect } from 'react';
import { reviewDraft, type ReviewState } from '@/app/app/ai/actions';
import { useConversion } from '@/components/ConversionModal';
import { EntryFields, type EntryDefaults } from '@/components/EntryFields';
import { useI18n } from '@/i18n/client';
import { fmt } from '@/i18n/format';
import { AlertTriangle, Check, ExternalLink, Sparkles, X } from 'lucide-react';
import { Badge, Button, Card, Notice, Spinner, fieldClass, labelClass } from '@/components/ui';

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

  const disabled = readOnly || pending;

  return (
    <Card className="border-sage ring-4 ring-sage-soft/60" data-testid="ai-draft-review">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="grid h-11 w-11 place-items-center rounded-2xl bg-sage-soft text-olive">
            <Sparkles aria-hidden="true" className="h-5 w-5" strokeWidth={1.9} />
          </span>
          <div>
            <h2 className="font-display text-xl font-semibold text-forest">{r.title}</h2>
            <p className="text-xs text-muted">
              {r.kinds[m.document_kind ?? 'other'] ?? r.kinds.other}
              {m.file?.name ? ` · ${m.file.name}` : ''} · {draft.model ?? 'AI'}
            </p>
          </div>
        </div>
        {pct !== null ? (
          <Badge tone={pct >= 85 ? 'olive' : pct >= 60 ? 'ochre' : 'brick'}>{fmt(r.confidence, { pct })}</Badge>
        ) : null}
      </div>

      <div className={`mt-5 grid gap-5 ${draft.hasFile ? 'lg:grid-cols-2' : ''}`}>
        {draft.hasFile ? (
          <div className="overflow-hidden rounded-2xl border border-line bg-white/60">
            <div className="flex items-center justify-between px-4 py-2.5 text-sm font-semibold text-forest">
              {r.original}
              <a
                href={docUrl}
                target="_blank"
                rel="noopener"
                className="group/link inline-flex h-9 items-center gap-1.5 rounded-xl px-3 text-xs text-olive transition-colors hover:bg-sage-soft"
              >
                {r.openNew.replace(' ↗', '')}
                <ExternalLink aria-hidden="true" className="h-3.5 w-3.5 transition-transform duration-300 group-hover/link:-translate-y-0.5 group-hover/link:translate-x-0.5" />
              </a>
            </div>
            {m.file?.media_type === 'application/pdf' ? (
              <iframe src={docUrl} title={r.original} className="h-[560px] w-full" loading="lazy" />
            ) : (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={docUrl} alt={r.original} className="max-h-[560px] w-full object-contain" loading="lazy" />
            )}
          </div>
        ) : null}

        <div>
          <div className="space-y-2 rounded-2xl bg-sage-soft/50 p-4 text-sm text-forest">
            <p>
              <span className="font-semibold">{r.suggestedCategory}</span> {m.suggested_category ?? '—'}
              {m.suggested_account ? (
                <>
                  {' '}
                  · <span className="font-semibold">{r.account}</span> {m.suggested_account}
                </>
              ) : null}
            </p>
            {m.vat_comment ? (
              <p>
                <span className="font-semibold">{r.vat}</span> {m.vat_comment}{' '}
                {m.vat_amount != null
                  ? fmt(r.vatInDoc, { amount: m.vat_amount, rate: m.vat_rate_percent != null ? `, ${m.vat_rate_percent}%` : '' })
                  : ''}
              </p>
            ) : null}
            {m.warnings && m.warnings.length > 0 ? (
              <ul className="space-y-1 pt-1 text-xs text-ochre">
                {m.warnings.map((w, i) => (
                  <li key={i} className="flex gap-1.5">
                    <AlertTriangle aria-hidden="true" className="mt-0.5 h-3.5 w-3.5 shrink-0" /> {w}
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
          {foreign ? (
            <Notice tone="warning" className="mt-3" icon={<AlertTriangle aria-hidden="true" className="h-4 w-4" />}>
              {fmt(r.foreignCurrency, { currency: draft.originalCurrency, amount: draft.amountOriginal ?? '—' })}
            </Notice>
          ) : null}

          <form action={action} className="mt-5 space-y-4">
            <input type="hidden" name="id" value={draft.id} />
            <EntryFields defaults={draft.defaults} disabled={disabled} />
            <div className="grid gap-4 sm:grid-cols-2">
              <label className={labelClass}>
                {r.category}
                <input name="category" defaultValue={m.suggested_category ?? ''} className={fieldClass} disabled={disabled} />
              </label>
              <label className={labelClass}>
                {r.accountField}
                <input name="account" defaultValue={m.suggested_account ?? ''} className={fieldClass} disabled={disabled} />
              </label>
            </div>
            <label className={labelClass}>
              {r.reason}
              <input name="reason" maxLength={500} className={fieldClass} disabled={disabled} />
            </label>

            {state && !state.ok ? (
              <Notice tone="danger" role="alert">
                {r.errors[state.code]}
              </Notice>
            ) : null}

            <div className="flex flex-wrap gap-3">
              <Button type="submit" name="decision" value="confirm" size="lg" disabled={disabled}>
                {pending ? <Spinner /> : <Check aria-hidden="true" className="h-5 w-5" />}
                {pending ? t.common.saving : r.confirm}
              </Button>
              <Button type="submit" name="decision" value="reject" variant="danger" size="lg" formNoValidate disabled={disabled}>
                <X aria-hidden="true" className="h-5 w-5" />
                {r.reject}
              </Button>
            </div>
            <p className="text-xs leading-relaxed text-muted">{r.afterNote}</p>
          </form>
        </div>
      </div>
    </Card>
  );
}
