import { ArrowLeft } from 'lucide-react';
import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { getSupabase } from '@/lib/session.server';
import { getI18n } from '@/i18n/server';
import { EditEntryForm } from '@/components/EditEntryForm';
import { VatDisclaimer } from '@/components/VatDisclaimer';
import { ButtonLink, Card, PageHeader } from '@/components/ui';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t.entry.editTitle };
}

interface EntryRow {
  id: string;
  entry_type: string;
  status: string;
  source: string;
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
}

const UUID_RE = /^[0-9a-f-]{36}$/i;

export default async function EditEntryPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID_RE.test(id)) notFound();

  const [supabase, { t }] = await Promise.all([getSupabase(), getI18n()]);
  const { data: entry } = await supabase
    .from('entries_and_documents')
    .select(
      'id, entry_type, status, source, original_currency, amount_original, amount_eur, amount_bgn, tax_event_date, issue_date, document_number, counterparty_name, description, counts_toward_vat',
    )
    .eq('id', id)
    .maybeSingle<EntryRow>();
  if (!entry) notFound();
  // AI черновите се потвърждават само през прегледа (с одит на корекциите).
  if (entry.status === 'ai_draft' && entry.source === 'ai') redirect(`/app/ai?draft=${entry.id}`);

  const currency = entry.original_currency === 'BGN' ? 'BGN' : 'EUR';
  const amount = entry.amount_original ?? (currency === 'BGN' ? entry.amount_bgn : entry.amount_eur) ?? '';

  return (
    <>
      <ButtonLink href="/app/vat" variant="quiet" size="sm" className="w-fit">
        <ArrowLeft aria-hidden="true" className="h-4 w-4" />
        {t.nav.vat}
      </ButtonLink>
      <PageHeader title={t.entry.editTitle} />
      <Card>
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
            counts_toward_vat: entry.counts_toward_vat,
          }}
        />
        <p className="mt-5 text-xs leading-relaxed text-muted">{t.entry.editHint}</p>
      </Card>
      <VatDisclaimer compact />
    </>
  );
}
