import Link from 'next/link';
import type { Metadata } from 'next';
import { getSessionUser, getSupabase } from '@/lib/session.server';
import { getCurrentOrganization } from '@/lib/org.server';
import { getCurrentTrial } from '@/lib/trial.server';
import { todayInSofia } from '@/lib/vat';
import { getI18n } from '@/i18n/server';
import { fmt, formatDate, formatMoney, formatNumber } from '@/i18n/format';
import { VatDisclaimer } from '@/components/VatDisclaimer';
import { GatedActions } from '@/components/GatedActions';
import { EntryForm } from '@/components/EntryForm';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t.nav.dashboard };
}

type Search = Promise<{ welcome?: string; converted?: string }>;

interface Entry {
  id: string;
  tax_event_date: string | null;
  counterparty_name: string | null;
  description: string | null;
  amount_eur: string | null;
  amount_bgn: string | null;
}

export default async function DashboardPage({ searchParams }: { searchParams: Search }) {
  const [user, org, trial, { t, locale }, supabase] = await Promise.all([
    getSessionUser(),
    getCurrentOrganization(),
    getCurrentTrial(),
    getI18n(),
    getSupabase(),
  ]);
  if (!user || !trial) return null; // layout-ът показва гост стартирането

  const { welcome, converted } = await searchParams;
  const readOnly = trial.status === 'trial_expired' || org?.role === 'viewer';

  const [{ data: entries }, { data: threshold }] = org
    ? await Promise.all([
        supabase
          .from('entries_and_documents')
          .select('id, tax_event_date, counterparty_name, description, amount_eur, amount_bgn')
          .eq('organization_id', org.id)
          .order('created_at', { ascending: false })
          .limit(10)
          .returns<Entry[]>(),
        supabase.rpc('get_vat_threshold_status', { p_org: org.id, p_as_of: todayInSofia() }).maybeSingle<{
          rolling_12m_total_eur: string;
          calendar_year_total_eur: string;
          rolling_12m_pct: string;
          threshold_eur: string;
        }>(),
      ])
    : [{ data: [] as Entry[] }, { data: null }];

  const money = (v: string | number | null, c: 'EUR' | 'BGN') => (v == null ? '—' : formatMoney(Number(v), c, locale));

  return (
    <>
      {welcome ? (
        <div className="rounded-xl border border-teal-200 bg-teal-50 px-4 py-3 text-sm text-teal-900" role="status">
          {converted === '0' ? t.dashboard.welcomeConvertFailed : t.dashboard.welcome}
        </div>
      ) : null}

      {threshold ? (
        <section className="rounded-xl border border-slate-200 bg-white p-4 text-sm">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-semibold text-slate-900">{t.dashboard.vatTitle}</h2>
            <Link href="/app/vat" className="text-teal-700 hover:underline">
              {t.dashboard.vatDetails}
            </Link>
          </div>
          <p className="mt-1 text-slate-600">
            {fmt(t.dashboard.vatLine, {
              rolling: money(threshold.rolling_12m_total_eur, 'EUR'),
              threshold: money(threshold.threshold_eur, 'EUR'),
              pct: formatNumber(Number(threshold.rolling_12m_pct), locale),
              year: money(threshold.calendar_year_total_eur, 'EUR'),
            })}
          </p>
          <div className="mt-2">
            <VatDisclaimer compact />
          </div>
        </section>
      ) : null}

      <div className="grid gap-4 md:grid-cols-2">
        <section className="rounded-xl border border-violet-200 bg-white p-4">
          <h2 className="text-sm font-semibold text-slate-900">{t.dashboard.aiTitle}</h2>
          <p className="mt-1 text-sm text-slate-600">{t.dashboard.aiText}</p>
          <p className="mt-1 text-xs text-slate-500">
            {trial.isGuest
              ? fmt(t.dashboard.aiGuestCredits, { left: trial.aiRemaining, total: trial.aiLimit })
              : t.dashboard.aiMemberCredits}
          </p>
          <Link
            href="/app/ai"
            className="mt-3 inline-block rounded-lg bg-violet-700 px-3 py-1.5 text-sm font-medium text-white hover:bg-violet-800"
          >
            {t.dashboard.aiOpen}
          </Link>
        </section>
        <GatedActions isGuest={trial.isGuest} />
      </div>

      {org && org.role !== 'viewer' ? <EntryForm organizationId={org.id} readOnly={readOnly} /> : null}

      <section className="rounded-xl border border-slate-200 bg-white p-4">
        <h2 className="text-sm font-semibold text-slate-900">{t.dashboard.recentTitle}</h2>
        {entries && entries.length > 0 ? (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="text-xs text-slate-500">
                <tr>
                  <th className="py-1">{t.vat.list.colDate}</th>
                  <th>{t.entry.fields.counterparty}</th>
                  <th>{t.entry.fields.description}</th>
                  <th className="text-right">EUR</th>
                  <th className="text-right">BGN</th>
                </tr>
              </thead>
              <tbody>
                {entries.map((e) => (
                  <tr key={e.id} className="border-t border-slate-100">
                    <td className="whitespace-nowrap py-1.5">{formatDate(e.tax_event_date, locale)}</td>
                    <td>{e.counterparty_name ?? '—'}</td>
                    <td className="max-w-xs truncate">{e.description ?? '—'}</td>
                    <td className="whitespace-nowrap text-right">{money(e.amount_eur, 'EUR')}</td>
                    <td className="whitespace-nowrap text-right">{money(e.amount_bgn, 'BGN')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="mt-2 text-sm text-slate-500">{t.dashboard.recentEmpty}</p>
        )}
      </section>
    </>
  );
}
