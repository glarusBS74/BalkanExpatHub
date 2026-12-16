import Link from 'next/link';
import type { Metadata } from 'next';
import { getSessionUser, getSupabase } from '@/lib/session.server';
import { getCurrentTrial } from '@/lib/trial.server';
import { getCurrentOrganization } from '@/lib/org.server';
import { computeVatTracking, inWindow, isCountable, todayInSofia, vatWindows, type VatEntry } from '@/lib/vat';
import { ENTRY_STATUSES, ENTRY_TYPES, type EntryStatus, type EntryType } from '@/lib/entries';
import { getI18n } from '@/i18n/server';
import { fmt, formatDate, formatDateTime, formatMoney, plural } from '@/i18n/format';
import { VatProgressCard } from '@/components/VatProgressCard';
import { VatAlert } from '@/components/VatAlert';
import { VatDisclaimer } from '@/components/VatDisclaimer';
import { EntryForm } from '@/components/EntryForm';
import { DeleteEntryButton } from '@/components/DeleteEntryButton';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t.nav.vat };
}

type Search = Promise<{ period?: string; status?: string; type?: string; q?: string; saved?: string }>;

interface ListEntry extends VatEntry {
  counterparty_name: string | null;
  description: string | null;
  document_number: string | null;
  source: string;
}

interface AuditRow {
  id: number;
  action: string;
  actor_id: string | null;
  diff: Record<string, unknown> | null;
  created_at: string;
}

export default async function VatPage({ searchParams }: { searchParams: Search }) {
  const [user, org, trial, { t, locale }, supabase] = await Promise.all([
    getSessionUser(),
    getCurrentOrganization(),
    getCurrentTrial(),
    getI18n(),
    getSupabase(),
  ]);
  if (!user || !trial || !org) return null;

  const params = await searchParams;
  const period = ['calendar', 'rolling', 'all'].includes(params.period ?? '') ? params.period! : 'rolling';
  const status = (ENTRY_STATUSES as readonly string[]).includes(params.status ?? '') ? params.status! : 'all';
  const type = (ENTRY_TYPES as readonly string[]).includes(params.type ?? '') ? params.type! : 'all';
  const q = (params.q ?? '').replace(/[,()%*\\]/g, ' ').trim().slice(0, 100);

  const asOf = todayInSofia();
  const windows = vatWindows(asOf);
  const calcFrom = windows.rolling12m.from < windows.calendarYear.from ? windows.rolling12m.from : windows.calendarYear.from;

  // 1) Изчисление: потвърдени приходи, които се броят към прага, в обединения прозорец.
  const calcQuery = supabase
    .from('entries_and_documents')
    .select('id, entry_type, status, tax_event_date, amount_eur, amount_bgn, counts_toward_vat')
    .eq('organization_id', org.id)
    .eq('entry_type', 'income')
    .eq('status', 'confirmed')
    .eq('counts_toward_vat', true)
    .gte('tax_event_date', calcFrom)
    .lte('tax_event_date', asOf)
    .returns<VatEntry[]>();

  // 2) AI чернови за приходи, които още чакат преглед (показват се отделно).
  const pendingQuery = supabase
    .from('entries_and_documents')
    .select('amount_eur')
    .eq('organization_id', org.id)
    .eq('status', 'ai_draft')
    .eq('entry_type', 'income')
    .returns<{ amount_eur: string | null }[]>();

  // 3) Детайлен списък с филтри.
  let listQuery = supabase
    .from('entries_and_documents')
    .select(
      'id, entry_type, status, source, tax_event_date, amount_eur, amount_bgn, counts_toward_vat, counterparty_name, description, document_number',
    )
    .eq('organization_id', org.id)
    .order('tax_event_date', { ascending: false, nullsFirst: false })
    .limit(500);
  if (period === 'calendar') listQuery = listQuery.gte('tax_event_date', windows.calendarYear.from).lte('tax_event_date', asOf);
  if (period === 'rolling') listQuery = listQuery.gte('tax_event_date', windows.rolling12m.from).lte('tax_event_date', asOf);
  if (status !== 'all') listQuery = listQuery.eq('status', status);
  if (type !== 'all') listQuery = listQuery.eq('entry_type', type);
  if (q) listQuery = listQuery.or(`counterparty_name.ilike.%${q}%,description.ilike.%${q}%,document_number.ilike.%${q}%`);

  // 4) Последни действия (одит) — видими за owner/accountant.
  const auditQuery = supabase
    .from('audit_logs')
    .select('id, action, actor_id, diff, created_at')
    .eq('organization_id', org.id)
    .order('created_at', { ascending: false })
    .limit(12)
    .returns<AuditRow[]>();

  const [{ data: calcRows }, { data: pending }, { data: listRows }, { data: audit }] = await Promise.all([
    calcQuery,
    pendingQuery,
    listQuery.returns<ListEntry[]>(),
    auditQuery,
  ]);

  const tracking = computeVatTracking({
    entries: calcRows ?? [],
    asOf,
    thresholdEur: org.vat_threshold_eur,
    thresholdBgn: org.vat_threshold_bgn,
    rate: org.eur_bgn_rate,
  });

  const canWrite = org.role !== 'viewer' && trial.status !== 'trial_expired';
  const rows = listRows ?? [];
  const money = (v: number, c: 'EUR' | 'BGN') => formatMoney(v, c, locale);
  const listTotalEur = rows.reduce((s, r) => s + Number(r.amount_eur ?? 0), 0);
  const listTotalBgn = rows.reduce((s, r) => s + Number(r.amount_bgn ?? 0), 0);
  const pendingCount = pending?.length ?? 0;
  const pendingEur = (pending ?? []).reduce((s, r) => s + Number(r.amount_eur ?? 0), 0);
  const select = 'rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm';
  const L = t.vat.list;

  return (
    <>
      <header>
        <h1 className="text-xl font-semibold text-slate-900">{fmt(t.vat.title, { org: org.name })}</h1>
        <p className="text-sm text-slate-500">
          {fmt(t.vat.subtitle, {
            date: formatDate(asOf, locale),
            eur: money(tracking.thresholdEur, 'EUR'),
            bgn: money(tracking.thresholdBgn, 'BGN'),
            rate: tracking.rate,
          })}
        </p>
      </header>

      {params.saved ? (
        <div className="rounded-xl border border-teal-200 bg-teal-50 px-4 py-2 text-sm text-teal-900" role="status">
          {t.vat.saved}
        </div>
      ) : null}

      <VatAlert tracking={tracking} isVatRegistered={org.is_vat_registered} />

      <div className="grid gap-4 md:grid-cols-2">
        <VatProgressCard
          title={t.vat.calendarTitle}
          period={tracking.calendarYear}
          thresholdEur={tracking.thresholdEur}
          thresholdBgn={tracking.thresholdBgn}
          testId="vat-calendar"
        />
        <VatProgressCard
          title={t.vat.rollingTitle}
          period={tracking.rolling12m}
          thresholdEur={tracking.thresholdEur}
          thresholdBgn={tracking.thresholdBgn}
          testId="vat-rolling"
        />
      </div>

      {pendingCount > 0 ? (
        <section className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-violet-200 bg-violet-50 px-4 py-3 text-sm text-violet-950">
          <p>
            <span className="font-semibold">{t.vat.pending.title}:</span>{' '}
            {plural(locale, pendingCount, t.vat.pending.text, { amount: money(pendingEur, 'EUR') })}
          </p>
          <Link href="/app/ai" className="font-medium text-violet-800 hover:underline">
            {t.vat.pending.link}
          </Link>
        </section>
      ) : null}

      <VatDisclaimer />

      {org.role !== 'viewer' ? <EntryForm organizationId={org.id} readOnly={!canWrite} /> : null}

      <section className="rounded-xl border border-slate-200 bg-white p-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h2 className="text-sm font-semibold text-slate-900">{L.title}</h2>
          <form method="get" className="flex flex-wrap items-end gap-2 text-sm">
            <select name="period" defaultValue={period} className={select} aria-label={L.periodRolling}>
              <option value="rolling">{L.periodRolling}</option>
              <option value="calendar">{L.periodCalendar}</option>
              <option value="all">{L.periodAll}</option>
            </select>
            <select name="status" defaultValue={status} className={select} aria-label={L.colStatus}>
              <option value="all">{L.statusAll}</option>
              {ENTRY_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {t.entry.statuses[s]}
                </option>
              ))}
            </select>
            <select name="type" defaultValue={type} className={select} aria-label={L.colType}>
              <option value="all">{L.typeAll}</option>
              {ENTRY_TYPES.map((ty) => (
                <option key={ty} value={ty}>
                  {t.entry.types[ty]}
                </option>
              ))}
            </select>
            <input name="q" defaultValue={q} placeholder={L.searchPlaceholder} className={`${select} w-56`} />
            <button className="rounded-lg bg-slate-900 px-3 py-1.5 text-white hover:bg-slate-700">{t.common.filter}</button>
            <Link href="/app/vat" className="px-1 py-1.5 text-slate-500 hover:text-slate-900">
              {t.common.clear}
            </Link>
          </form>
        </div>

        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-left text-sm" data-testid="vat-entries">
            <thead className="text-xs text-slate-500">
              <tr>
                <th className="py-2">{L.colDate}</th>
                <th>{L.colType}</th>
                <th>{L.colStatus}</th>
                <th>{L.colParty}</th>
                <th className="text-right">EUR</th>
                <th className="text-right">BGN</th>
                <th className="text-center">{L.colYear}</th>
                <th className="text-center">{L.colRolling}</th>
                {canWrite ? <th className="text-right">{L.colActions}</th> : null}
              </tr>
            </thead>
            <tbody>
              {rows.map((e) => {
                const countable = isCountable(e);
                const inYear = countable && inWindow(e.tax_event_date, tracking.calendarYear);
                const inRolling = countable && inWindow(e.tax_event_date, tracking.rolling12m);
                return (
                  <tr key={e.id} className={`border-t border-slate-100 ${countable ? '' : 'text-slate-400'}`}>
                    <td className="whitespace-nowrap py-1.5">{formatDate(e.tax_event_date, locale)}</td>
                    <td>{t.entry.types[e.entry_type as EntryType] ?? e.entry_type}</td>
                    <td>
                      {t.entry.statuses[e.status as EntryStatus] ?? e.status}
                      {e.source === 'ai' ? <span className="ml-1 text-xs text-violet-600">AI</span> : null}
                      {e.entry_type === 'income' && e.counts_toward_vat === false ? (
                        <span className="ml-1 rounded bg-slate-100 px-1 text-xs text-slate-500">{L.excluded}</span>
                      ) : null}
                    </td>
                    <td className="max-w-xs truncate">
                      {e.counterparty_name ?? '—'}
                      {e.document_number ? <span className="text-slate-400"> · № {e.document_number}</span> : null}
                      {e.description ? <span className="block truncate text-xs text-slate-500">{e.description}</span> : null}
                    </td>
                    <td className="whitespace-nowrap text-right">{e.amount_eur != null ? money(Number(e.amount_eur), 'EUR') : '—'}</td>
                    <td className="whitespace-nowrap text-right">{e.amount_bgn != null ? money(Number(e.amount_bgn), 'BGN') : '—'}</td>
                    <td className="text-center" title={inYear ? L.countedYear : L.notCounted}>
                      {inYear ? '✓' : '–'}
                    </td>
                    <td className="text-center" title={inRolling ? L.countedRolling : L.notCounted}>
                      {inRolling ? '✓' : '–'}
                    </td>
                    {canWrite ? (
                      <td className="space-x-3 whitespace-nowrap text-right">
                        {e.status === 'ai_draft' && e.source === 'ai' ? (
                          <Link href={`/app/ai?draft=${e.id}`} className="text-violet-700 hover:underline">
                            {t.common.review}
                          </Link>
                        ) : (
                          <Link href={`/app/entries/${e.id}/edit`} className="text-teal-700 hover:underline">
                            {t.common.edit}
                          </Link>
                        )}
                        <DeleteEntryButton id={e.id} label={e.counterparty_name ?? formatDate(e.tax_event_date, locale)} />
                      </td>
                    ) : null}
                  </tr>
                );
              })}
            </tbody>
            {rows.length > 0 ? (
              <tfoot className="border-t border-slate-200 text-xs text-slate-600">
                <tr>
                  <td colSpan={4} className="py-2">
                    {plural(locale, rows.length, L.footer)}
                  </td>
                  <td className="whitespace-nowrap text-right">{money(listTotalEur, 'EUR')}</td>
                  <td className="whitespace-nowrap text-right">{money(listTotalBgn, 'BGN')}</td>
                  <td colSpan={canWrite ? 3 : 2} />
                </tr>
              </tfoot>
            ) : null}
          </table>
          {rows.length === 0 ? <p className="mt-2 text-sm text-slate-500">{L.empty}</p> : null}
        </div>
        <p className="mt-2 text-xs text-slate-500">{L.note}</p>
      </section>

      {audit && audit.length > 0 ? (
        <section className="rounded-xl border border-slate-200 bg-white p-4" data-testid="audit-log">
          <h2 className="text-sm font-semibold text-slate-900">{t.vat.audit.title}</h2>
          <ul className="mt-2 divide-y divide-slate-100 text-sm">
            {audit.map((a) => {
              const changed = a.action.endsWith('.update') && a.diff ? Object.keys(a.diff).filter((k) => k !== 'updated_at') : [];
              return (
                <li key={a.id} className="flex flex-wrap justify-between gap-2 py-1.5">
                  <span>
                    {t.vat.audit.actions[a.action] ?? a.action}
                    {changed.length > 0 ? <span className="text-xs text-slate-500"> · {changed.join(', ')}</span> : null}
                  </span>
                  <span className="text-xs text-slate-500">
                    {a.actor_id === user.id ? t.vat.audit.you : a.actor_id ? t.vat.audit.otherUser : t.vat.audit.system} ·{' '}
                    {formatDateTime(a.created_at, locale)}
                  </span>
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}
    </>
  );
}
