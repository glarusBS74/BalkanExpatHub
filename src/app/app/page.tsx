import Link from 'next/link';
import type { SupabaseClient } from '@supabase/supabase-js';
import { todayInSofia } from '@/lib/vat';
import { VatDisclaimer } from '@/components/VatDisclaimer';
import { createClient } from '@/lib/supabase/server';
import { getTrialState } from '@/lib/trial.server';
import { ConversionProvider } from '@/components/ConversionModal';
import { GuestBootstrap } from '@/components/GuestBootstrap';
import { TrialBanner } from '@/components/TrialBanner';
import { GatedActions } from '@/components/GatedActions';
import { EntryForm } from '@/components/EntryForm';

export const metadata = { title: 'Табло — BalkanExpatHub' };

type Search = Promise<{ welcome?: string; converted?: string }>;

interface Entry {
  id: string;
  tax_event_date: string | null;
  counterparty_name: string | null;
  description: string | null;
  amount_eur: string | null;
  amount_bgn: string | null;
  status: string;
}

async function ensureOrganization(supabase: SupabaseClient, userId: string, canWrite: boolean) {
  const { data: membership } = await supabase
    .from('organization_members')
    .select('organization_id, organizations(name)')
    .eq('user_id', userId)
    .order('created_at', { ascending: true })
    .limit(1)
    .maybeSingle<{ organization_id: string; organizations: { name: string } | null }>();

  if (membership) return { id: membership.organization_id, name: membership.organizations?.name ?? 'Моята дейност' };
  if (!canWrite) return null;

  const { data: org, error } = await supabase
    .from('organizations')
    .insert({ owner_id: userId, name: 'Моята дейност' })
    .select('id, name')
    .single<{ id: string; name: string }>();
  if (error) {
    console.error('ensureOrganization failed', error);
    return null;
  }
  return org;
}

export default async function AppPage({ searchParams }: { searchParams: Search }) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  // Първо посещение: без регистрация → автоматична гост сесия.
  if (!user) return <GuestBootstrap />;

  const { welcome, converted } = await searchParams;
  const trial = await getTrialState(supabase, user);
  const readOnly = trial.status === 'trial_expired';
  const org = await ensureOrganization(supabase, user.id, !readOnly);

  const [{ data: entries }, { data: threshold }] = org
    ? await Promise.all([
        supabase
          .from('entries_and_documents')
          .select('id, tax_event_date, counterparty_name, description, amount_eur, amount_bgn, status')
          .eq('organization_id', org.id)
          .order('created_at', { ascending: false })
          .limit(20)
          .returns<Entry[]>(),
        supabase.rpc('get_vat_threshold_status', { p_org: org.id, p_as_of: todayInSofia() }).maybeSingle<{
          rolling_12m_total_eur: string;
          calendar_year_total_eur: string;
          rolling_12m_pct: string;
          threshold_eur: string;
        }>(),
      ])
    : [{ data: [] as Entry[] }, { data: null }];

  return (
    <ConversionProvider initialReason={readOnly ? 'trial_expired' : null}>
      <main className="mx-auto max-w-5xl space-y-4 px-4 py-6">
        <header className="flex items-center justify-between">
          <div>
            <h1 className="text-xl font-semibold text-slate-900">BalkanExpatHub</h1>
            <p className="text-sm text-slate-500">
              {trial.isGuest ? 'Гост (пробен режим)' : user.email} · {org?.name ?? '—'}
            </p>
          </div>
          {!trial.isGuest ? (
            <form action="/auth/signout" method="post">
              <button className="text-sm text-slate-500 hover:text-slate-900">Изход</button>
            </form>
          ) : null}
        </header>

        {welcome ? (
          <div className="rounded-xl border border-teal-200 bg-teal-50 px-4 py-3 text-sm text-teal-900">
            {converted === '0'
              ? 'Акаунтът е създаден, но прехвърлянето на гост данните не успя. Свържи се с нас.'
              : 'Добре дошъл! Акаунтът е активен и всички данни от пробния период са запазени.'}
          </div>
        ) : null}

        <TrialBanner trial={trial} />

        {threshold ? (
          <section className="rounded-xl border border-slate-200 bg-white p-4 text-sm">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-semibold text-slate-900">ДДС праг</h2>
              <Link href="/app/vat" className="text-teal-700 hover:underline">
                Подробно табло →
              </Link>
            </div>
            <p className="mt-1 text-slate-600">
              Последни 12 месеца: <strong>{Number(threshold.rolling_12m_total_eur).toFixed(2)} €</strong> от{' '}
              {Number(threshold.threshold_eur).toLocaleString('bg-BG')} € ({threshold.rolling_12m_pct}%) · Тази година:{' '}
              <strong>{Number(threshold.calendar_year_total_eur).toFixed(2)} €</strong>
            </p>
            <div className="mt-2">
              <VatDisclaimer compact />
            </div>
          </section>
        ) : null}

        <div className="grid gap-4 md:grid-cols-2">
          <section className="rounded-xl border border-violet-200 bg-white p-4">
            <h2 className="text-sm font-semibold text-slate-900">AI помощник за документи</h2>
            <p className="mt-1 text-sm text-slate-600">
              Качи фактура или бележка — AI предлага чернова, ти я проверяваш и потвърждаваш.
            </p>
            <p className="mt-1 text-xs text-slate-500">
              {trial.isGuest ? `Безплатни AI анализи: ${trial.aiRemaining} от ${trial.aiLimit}` : 'С AI кредити от плана или пакета'}
            </p>
            <Link
              href="/app/ai"
              className="mt-3 inline-block rounded-lg bg-violet-700 px-3 py-1.5 text-sm font-medium text-white hover:bg-violet-800"
            >
              Отвори AI помощника →
            </Link>
          </section>
          <GatedActions isGuest={trial.isGuest} />
        </div>

        {org ? <EntryForm organizationId={org.id} readOnly={readOnly} /> : null}

        <section className="rounded-xl border border-slate-200 bg-white p-4">
          <h2 className="text-sm font-semibold text-slate-900">Последни записи</h2>
          {entries && entries.length > 0 ? (
            <table className="mt-3 w-full text-left text-sm">
              <thead className="text-slate-500">
                <tr>
                  <th className="py-1">Дата</th>
                  <th>Контрагент</th>
                  <th>Описание</th>
                  <th className="text-right">EUR</th>
                  <th className="text-right">BGN</th>
                </tr>
              </thead>
              <tbody>
                {entries.map((e) => (
                  <tr key={e.id} className="border-t border-slate-100">
                    <td className="py-1.5">{e.tax_event_date ?? '—'}</td>
                    <td>{e.counterparty_name ?? '—'}</td>
                    <td>{e.description ?? '—'}</td>
                    <td className="text-right">{e.amount_eur ?? '—'}</td>
                    <td className="text-right">{e.amount_bgn ?? '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="mt-2 text-sm text-slate-500">Още няма записи.</p>
          )}
        </section>
      </main>
    </ConversionProvider>
  );
}
