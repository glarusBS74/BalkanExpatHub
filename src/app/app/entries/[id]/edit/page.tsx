import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { getTrialState } from '@/lib/trial.server';
import { ConversionProvider } from '@/components/ConversionModal';
import { EditEntryForm } from '@/components/EditEntryForm';
import { VatDisclaimer } from '@/components/VatDisclaimer';

export const metadata = { title: 'Редакция на запис — BalkanExpatHub' };

interface EntryRow {
  id: string;
  entry_type: string;
  status: string;
  original_currency: string;
  amount_original: string | null;
  amount_eur: string | null;
  amount_bgn: string | null;
  tax_event_date: string | null;
  issue_date: string | null;
  document_number: string | null;
  counterparty_name: string | null;
  description: string | null;
}

const UUID_RE = /^[0-9a-f-]{36}$/i;

export default async function EditEntryPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID_RE.test(id)) notFound();

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect('/app');

  const [{ data: entry }, trial] = await Promise.all([
    supabase
      .from('entries_and_documents')
      .select('id, entry_type, status, original_currency, amount_original, amount_eur, amount_bgn, tax_event_date, issue_date, document_number, counterparty_name, description')
      .eq('id', id)
      .maybeSingle<EntryRow>(),
    getTrialState(supabase, user),
  ]);
  if (!entry) notFound();

  const currency = entry.original_currency === 'BGN' ? 'BGN' : 'EUR';
  const amount = entry.amount_original ?? (currency === 'BGN' ? entry.amount_bgn : entry.amount_eur) ?? '';

  return (
    <ConversionProvider initialReason={trial.status === 'trial_expired' ? 'trial_expired' : null}>
      <main className="mx-auto max-w-3xl space-y-4 px-4 py-6">
        <Link href="/app/vat" className="text-sm text-teal-700 hover:underline">
          ← ДДС праг
        </Link>
        <h1 className="text-xl font-semibold text-slate-900">Редакция на запис</h1>
        <section className="rounded-xl border border-slate-200 bg-white p-5">
          <EditEntryForm
            id={entry.id}
            defaults={{
              entry_type: entry.entry_type,
              status: entry.status,
              amount: String(amount),
              currency,
              tax_event_date: entry.tax_event_date ?? undefined,
              issue_date: entry.issue_date,
              document_number: entry.document_number,
              counterparty_name: entry.counterparty_name,
              description: entry.description,
            }}
          />
          <p className="mt-4 text-xs text-slate-500">
            Сумата в другата валута се преизчислява автоматично по курс 1 EUR = 1,95583 лв. Всяка промяна се записва в
            одита (старата и новата стойност).
          </p>
        </section>
        <VatDisclaimer compact />
      </main>
    </ConversionProvider>
  );
}
