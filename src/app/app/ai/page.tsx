import Link from 'next/link';
import type { Metadata } from 'next';
import { getSessionUser, getSupabase } from '@/lib/session.server';
import { getCurrentTrial } from '@/lib/trial.server';
import { getCurrentOrganization } from '@/lib/org.server';
import { getI18n } from '@/i18n/server';
import { fmt, formatDate, formatMoney } from '@/i18n/format';
import { AiDisclaimer } from '@/components/AiDisclaimer';
import { AiDocumentUpload } from '@/components/AiDocumentUpload';
import { AiDraftReview, type AiDraftView } from '@/components/AiDraftReview';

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
      <header>
        <h1 className="text-xl font-semibold text-slate-900">{t.ai.title}</h1>
        <p className="text-sm text-slate-500">{t.ai.subtitle}</p>
      </header>

      {reviewed === 'confirmed' ? (
        <div className="rounded-xl border border-teal-200 bg-teal-50 px-4 py-2 text-sm text-teal-900" role="status">
          {t.ai.reviewedConfirmed}{' '}
          <Link href="/app/vat" className="underline">
            {t.ai.viewVat}
          </Link>
        </div>
      ) : reviewed === 'rejected' ? (
        <div className="rounded-xl border border-slate-200 bg-slate-100 px-4 py-2 text-sm text-slate-700" role="status">
          {t.ai.reviewedRejected}
        </div>
      ) : null}

      <AiDisclaimer />

      {selected ? (
        <AiDraftReview draft={toView(selected)} readOnly={readOnly} />
      ) : draftId ? (
        <p className="text-sm text-slate-500">{t.ai.draftNotFound}</p>
      ) : null}

      <AiDocumentUpload trial={trial} readOnly={readOnly} />

      <section className="rounded-xl border border-slate-200 bg-white p-4">
        <h2 className="text-sm font-semibold text-slate-900">{fmt(t.ai.draftsTitle, { n: drafts.length })}</h2>
        {drafts.length === 0 ? (
          <p className="mt-2 text-sm text-slate-500">{t.ai.draftsEmpty}</p>
        ) : (
          <ul className="mt-2 divide-y divide-slate-100 text-sm">
            {drafts.map((d) => (
              <li key={d.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span>
                  {d.counterparty_name ?? t.ai.noCounterparty}
                  {d.document_number ? <span className="text-slate-400"> · № {d.document_number}</span> : null}
                  <span className="block text-xs text-slate-500">
                    {formatDate(d.tax_event_date ?? d.issue_date, locale)} ·{' '}
                    {d.amount_eur != null
                      ? formatMoney(Number(d.amount_eur), 'EUR', locale)
                      : d.amount_original != null
                        ? `${d.amount_original} ${d.original_currency}`
                        : t.ai.noAmount}
                  </span>
                </span>
                <Link
                  href={`/app/ai?draft=${d.id}`}
                  className={`rounded-lg px-3 py-1 text-sm ${d.id === selected?.id ? 'bg-violet-100 text-violet-900' : 'text-violet-700 hover:underline'}`}
                >
                  {d.id === selected?.id ? t.ai.reviewing : t.common.review}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
