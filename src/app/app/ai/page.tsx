import Link from 'next/link';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { getTrialState } from '@/lib/trial.server';
import { getCurrentOrganization } from '@/lib/org.server';
import { formatDate, formatMoney } from '@/lib/vat';
import { ConversionProvider } from '@/components/ConversionModal';
import { TrialBanner } from '@/components/TrialBanner';
import { AiDisclaimer } from '@/components/AiDisclaimer';
import { AiDocumentUpload } from '@/components/AiDocumentUpload';
import { AiDraftReview, type AiDraftView } from '@/components/AiDraftReview';

export const metadata = { title: 'AI помощник — BalkanExpatHub' };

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
  ai_confidence: string | null;
  ai_model: string | null;
  ai_metadata: AiDraftView['meta'] | null;
  file_path: string | null;
  created_at: string;
}

const UUID_RE = /^[0-9a-f-]{36}$/i;
const COLUMNS =
  'id, entry_type, original_currency, amount_original, amount_eur, amount_bgn, tax_event_date, issue_date, document_number, counterparty_name, description, ai_confidence, ai_model, ai_metadata, file_path, created_at';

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
    },
  };
}

export default async function AiPage({ searchParams }: { searchParams: Search }) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect('/app');
  const org = await getCurrentOrganization(supabase, user.id);
  if (!org) redirect('/app');

  const { draft: draftId, reviewed } = await searchParams;

  const [trial, { data: pending }, { data: selected }] = await Promise.all([
    getTrialState(supabase, user),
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
      ? supabase
          .from('entries_and_documents')
          .select(COLUMNS)
          .eq('id', draftId)
          .eq('status', 'ai_draft')
          .maybeSingle<DraftRow>()
      : Promise.resolve({ data: null as DraftRow | null }),
  ]);

  const readOnly = org.role === 'viewer' || trial.status === 'trial_expired';
  const drafts = pending ?? [];

  return (
    <ConversionProvider initialReason={trial.status === 'trial_expired' ? 'trial_expired' : null}>
      <main className="mx-auto max-w-4xl space-y-4 px-4 py-6">
        <header>
          <Link href="/app" className="text-sm text-teal-700 hover:underline">
            ← Табло
          </Link>
          <h1 className="text-xl font-semibold text-slate-900">AI помощник за документи</h1>
          <p className="text-sm text-slate-500">
            Качи документ → AI предлага чернова → ти проверяваш, коригираш и потвърждаваш.
          </p>
        </header>

        {reviewed === 'confirmed' ? (
          <div className="rounded-xl border border-teal-200 bg-teal-50 px-4 py-2 text-sm text-teal-900">
            Черновата е потвърдена и добавена. <Link href="/app/vat" className="underline">Виж ДДС таблото →</Link>
          </div>
        ) : reviewed === 'rejected' ? (
          <div className="rounded-xl border border-slate-200 bg-slate-100 px-4 py-2 text-sm text-slate-700">
            Черновата е отхвърлена и няма да се брои в оборота.
          </div>
        ) : null}

        <TrialBanner trial={trial} />
        <AiDisclaimer />

        {selected ? (
          <AiDraftReview draft={toView(selected)} readOnly={readOnly} />
        ) : draftId ? (
          <p className="text-sm text-slate-500">Черновата не е намерена или вече е прегледана.</p>
        ) : null}

        <AiDocumentUpload trial={trial} readOnly={readOnly} />

        <section className="rounded-xl border border-slate-200 bg-white p-4">
          <h2 className="text-sm font-semibold text-slate-900">Чернови за преглед ({drafts.length})</h2>
          {drafts.length === 0 ? (
            <p className="mt-2 text-sm text-slate-500">Няма непрегледани AI чернови.</p>
          ) : (
            <ul className="mt-2 divide-y divide-slate-100 text-sm">
              {drafts.map((d) => (
                <li key={d.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <span>
                    {d.counterparty_name ?? 'Без контрагент'}
                    {d.document_number ? <span className="text-slate-400"> · № {d.document_number}</span> : null}
                    <span className="block text-xs text-slate-500">
                      {formatDate(d.tax_event_date ?? d.issue_date)} ·{' '}
                      {d.amount_eur != null
                        ? formatMoney(Number(d.amount_eur), 'EUR')
                        : d.amount_original != null
                          ? `${d.amount_original} ${d.original_currency}`
                          : 'без сума'}
                    </span>
                  </span>
                  <Link
                    href={`/app/ai?draft=${d.id}`}
                    className={`rounded-lg px-3 py-1 text-sm ${d.id === selected?.id ? 'bg-violet-100 text-violet-900' : 'text-violet-700 hover:underline'}`}
                  >
                    {d.id === selected?.id ? 'Преглежда се' : 'Прегледай'}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      </main>
    </ConversionProvider>
  );
}
