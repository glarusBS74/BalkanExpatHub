import { FileText, Gauge, Sparkles } from 'lucide-react';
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
import { ArrowRight, ButtonLink, Card, CardTitle, Notice } from '@/components/ui';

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

  const rollingPct = threshold ? Number(threshold.rolling_12m_pct) : 0;

  return (
    <>
      {welcome ? (
        <Notice tone={converted === '0' ? 'warning' : 'success'} icon={<Sparkles aria-hidden="true" className="h-5 w-5" />}>
          {converted === '0' ? t.dashboard.welcomeConvertFailed : t.dashboard.welcome}
        </Notice>
      ) : null}

      <div className="grid gap-5 lg:grid-cols-5">
        {threshold ? (
          <Card className="lg:col-span-3" interactive>
            <div className="flex items-center justify-between gap-3">
              <CardTitle className="flex items-center gap-2">
                <Gauge aria-hidden="true" className="h-5 w-5 text-olive" strokeWidth={1.9} /> {t.dashboard.vatTitle}
              </CardTitle>
              <ButtonLink href="/app/vat" variant="ghost" size="sm" className="group/link">
                {t.dashboard.vatDetails.replace(' →', '')}
                <ArrowRight />
              </ButtonLink>
            </div>
            <p className="mt-5 font-display text-5xl font-semibold tabular-nums text-forest">
              {formatNumber(rollingPct, locale)}
              <span className="text-2xl text-muted">%</span>
            </p>
            <div className="mt-4 h-3 overflow-hidden rounded-full bg-sage-soft" aria-hidden="true">
              <div
                className={`h-full origin-left animate-grow rounded-full ${rollingPct >= 95 ? 'bg-brick' : rollingPct >= 85 ? 'bg-[#b5652a]' : rollingPct >= 70 ? 'bg-[#b88a2c]' : 'bg-olive'}`}
                style={{ width: `${Math.min(100, rollingPct)}%` }}
              />
            </div>
            <p className="mt-4 text-sm leading-relaxed text-muted">
              {fmt(t.dashboard.vatLine, {
                rolling: money(threshold.rolling_12m_total_eur, 'EUR'),
                threshold: money(threshold.threshold_eur, 'EUR'),
                pct: formatNumber(rollingPct, locale),
                year: money(threshold.calendar_year_total_eur, 'EUR'),
              })}
            </p>
            <div className="mt-3">
              <VatDisclaimer compact />
            </div>
          </Card>
        ) : null}

        <Card className="flex flex-col lg:col-span-2" interactive>
          <span className="grid h-12 w-12 place-items-center rounded-2xl bg-sage-soft text-olive">
            <FileText aria-hidden="true" className="h-6 w-6" strokeWidth={1.8} />
          </span>
          <CardTitle className="mt-4">{t.dashboard.aiTitle}</CardTitle>
          <p className="mt-1.5 text-sm leading-relaxed text-muted">{t.dashboard.aiText}</p>
          <p className="mt-3 text-sm font-semibold text-olive">
            {trial.isGuest
              ? fmt(t.dashboard.aiGuestCredits, { left: trial.aiRemaining, total: trial.aiLimit })
              : t.dashboard.aiMemberCredits}
          </p>
          <div className="mt-auto pt-5">
            <ButtonLink href="/app/ai" size="lg" block>
              <Sparkles aria-hidden="true" className="h-5 w-5" />
              {t.dashboard.aiOpen.replace(' →', '')}
            </ButtonLink>
          </div>
        </Card>
      </div>

      {org && org.role !== 'viewer' ? <EntryForm organizationId={org.id} readOnly={readOnly} /> : null}

      <div className="grid gap-5 lg:grid-cols-5">
        <Card className="lg:col-span-3">
          <CardTitle>{t.dashboard.recentTitle}</CardTitle>
          {entries && entries.length > 0 ? (
            <ul className="mt-4 divide-y divide-line/70">
              {entries.map((e) => (
                <li key={e.id} className="flex items-center justify-between gap-4 rounded-xl px-2 py-3 transition-colors duration-200 hover:bg-white/60">
                  <span className="min-w-0">
                    <span className="block truncate font-semibold text-ink">{e.counterparty_name ?? e.description ?? '—'}</span>
                    <span className="block text-xs text-muted">{formatDate(e.tax_event_date, locale)}</span>
                  </span>
                  <span className="text-right">
                    <span className="block font-semibold tabular-nums text-forest">{money(e.amount_eur, 'EUR')}</span>
                    <span className="block text-xs tabular-nums text-muted">{money(e.amount_bgn, 'BGN')}</span>
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-4 rounded-2xl border border-dashed border-sage/70 px-4 py-8 text-center text-sm text-muted">
              {t.dashboard.recentEmpty}
            </p>
          )}
        </Card>
        <div className="lg:col-span-2">
          <GatedActions isGuest={trial.isGuest} />
        </div>
      </div>
    </>
  );
}
