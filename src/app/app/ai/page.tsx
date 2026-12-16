import { CheckCircle2, FileText, Sparkles } from 'lucide-react';
import type { Metadata } from 'next';
import { getSessionUser, getSupabase } from '@/lib/session.server';
import { getCurrentTrial } from '@/lib/trial.server';
import { getCurrentOrganization } from '@/lib/org.server';
import { getI18n } from '@/i18n/server';
import { fmt, formatDate, formatMoney } from '@/i18n/format';
import { AiDisclaimer } from '@/components/AiDisclaimer';
import { AiDocumentUpload } from '@/components/AiDocumentUpload';
import { AiDraftReview, type AiDraftView } from '@/components/AiDraftReview';
import { ArrowRight, Badge, ButtonLink, Card, CardTitle, Notice, PageHeader } from '@/components/ui';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t.nav.ai };
}

type Search = Promise<{ draft?: string; reviewed?: string }>;

interface DraftRow {
  id: string;
  entry_type: string;
  original_currency: string;
  amount_original: string | null;
  amount_eur: string | null;
  amount_bgn: string | null;
  tax_event_date: string | null;
  issue_date: string | null;
  document_number: string | null;
  counterparty_name: string | null;
  description: string | null;
  counts_toward_vat: boolean;
  ai_confidence: string | null;
  ai_model: string | null;
  ai_metadata: AiDraftView['meta'] | null;
  file_path: string | null;
  created_at: string;
}

const UUID_RE = /^[0-9a-f-]{36}$/i;
const COLUMNS =
  'id, entry_type, original_currency, amount_original, amount_eur, amount_bgn, tax_event_date, issue_date, document_number, counterparty_name, description, counts_toward_vat, ai_confidence, ai_model, ai_metadata, file_path, created_at';

function toView(d: DraftRow): AiDraftView {
  const currency = d.original_currency === 'BGN' ? 'BGN' : 'EUR';
  const amount = d.original_currency === 'BGN' ? d.amount_bgn : d.original_currency === 'EUR' ? d.amount_eur : null;
  return {
    id: d.id,
    originalCurrency: d.original_currency,
    amountOriginal: d.amount_original,
    confidence: d.ai_confidence !== null ? Number(d.ai_confidence) : null,
    model: d.ai_model,
    hasFile: !!d.file_path,
    meta: d.ai_metadata ?? {},
    defaults: {
      entry_type: d.entry_type,
      amount: amount ?? '',
      currency,
      tax_event_date: d.tax_event_date ?? undefined,
      issue_date: d.issue_date,
      document_number: d.document_number,
      counterparty_name: d.counterparty_name,
      description: d.description,
      counts_toward_vat: d.counts_toward_vat,
    },
  };
}

export default async function AiPage({ searchParams }: { searchParams: Search }) {
  const [user, org, trial, { t, locale }, supabase] = await Promise.all([
    getSessionUser(),
    getCurrentOrganization(),
    getCurrentTrial(),
    getI18n(),
    getSupabase(),
  ]);
  if (!user || !trial || !org) return null;

  const { draft: draftId, reviewed } = await searchParams;

  const [{ data: pending }, { data: selected }] = await Promise.all([
    supabase
      .from('entries_and_documents')
      .select(COLUMNS)
      .eq('organization_id', org.id)
      .eq('status', 'ai_draft')
      .eq('source', 'ai')
      .order('created_at', { ascending: false })
      .limit(50)
      .returns<DraftRow[]>(),
    draftId && UUID_RE.test(draftId)
      ? supabase.from('entries_and_documents').select(COLUMNS).eq('id', draftId).eq('status', 'ai_draft').maybeSingle<DraftRow>()
      : Promise.resolve({ data: null as DraftRow | null }),
  ]);

  const readOnly = org.role === 'viewer' || trial.status === 'trial_expired';
  const drafts = pending ?? [];

  return (
    <>
      <PageHeader title={t.ai.title} subtitle={t.ai.subtitle} />

      {reviewed === 'confirmed' ? (
        <Notice tone="success" icon={<CheckCircle2 aria-hidden="true" className="h-5 w-5" />}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span>{t.ai.reviewedConfirmed}</span>
            <ButtonLink href="/app/vat" variant="secondary" size="sm" className="group/link">
              {t.ai.viewVat.replace(' →', '')}
              <ArrowRight />
            </ButtonLink>
          </div>
        </Notice>
      ) : reviewed === 'rejected' ? (
        <Notice>{t.ai.reviewedRejected}</Notice>
      ) : null}

      {selected ? (
        <AiDraftReview draft={toView(selected)} readOnly={readOnly} />
      ) : draftId ? (
        <Notice>{t.ai.draftNotFound}</Notice>
      ) : null}

      <div className="grid gap-5 lg:grid-cols-5">
        <div className="lg:col-span-3">
          <AiDocumentUpload trial={trial} readOnly={readOnly} />
        </div>
        <Card className="lg:col-span-2">
          <CardTitle>{fmt(t.ai.draftsTitle, { n: drafts.length })}</CardTitle>
          {drafts.length === 0 ? (
            <p className="mt-4 rounded-2xl border border-dashed border-sage/70 px-4 py-8 text-center text-sm text-muted">
              {t.ai.draftsEmpty}
            </p>
          ) : (
            <ul className="mt-4 space-y-2">
              {drafts.map((d) => {
                const active = d.id === selected?.id;
                return (
                  <li key={d.id}>
                    <ButtonLink
                      href={`/app/ai?draft=${d.id}`}
                      variant={active ? 'secondary' : 'ghost'}
                      block
                      className="h-auto justify-between whitespace-normal px-4 py-3 text-left"
                    >
                      <span className="flex min-w-0 items-center gap-3">
                        <FileText aria-hidden="true" className="h-5 w-5 shrink-0 text-olive" strokeWidth={1.8} />
                        <span className="min-w-0">
                          <span className="block truncate">{d.counterparty_name ?? t.ai.noCounterparty}</span>
                          <span className="block text-xs font-normal text-muted">
                            {formatDate(d.tax_event_date ?? d.issue_date, locale)} ·{' '}
                            {d.amount_eur != null
                              ? formatMoney(Number(d.amount_eur), 'EUR', locale)
                              : d.amount_original != null
                                ? `${d.amount_original} ${d.original_currency}`
                                : t.ai.noAmount}
                          </span>
                        </span>
                      </span>
                      {active ? (
                        <Badge>{t.ai.reviewing}</Badge>
                      ) : (
                        <Sparkles aria-hidden="true" className="h-4 w-4 shrink-0 text-olive" />
                      )}
                    </ButtonLink>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
      </div>

      <AiDisclaimer />
    </>
  );
}
