import Link from 'next/link';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { getTrialState } from '@/lib/trial.server';
import { getCurrentOrganization } from '@/lib/org.server';
import {
  computeVatTracking,
  formatDate,
  formatMoney,
  inWindow,
  isCountable,
  todayInSofia,
  vatWindows,
  type VatEntry,
} from '@/lib/vat';
import { ENTRY_STATUS_LABEL, ENTRY_TYPE_LABEL, type EntryStatus, type EntryType } from '@/lib/entries';
import { ConversionProvider } from '@/components/ConversionModal';
import { TrialBanner } from '@/components/TrialBanner';
import { VatProgressCard } from '@/components/VatProgressCard';
import { VatAlert } from '@/components/VatAlert';
import { VatDisclaimer } from '@/components/VatDisclaimer';
import { EntryForm } from '@/components/EntryForm';
import { DeleteEntryButton } from '@/components/DeleteEntryButton';

export const metadata = { title: 'ДДС праг — BalkanExpatHub' };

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
  entity_id: string | null;
  diff: Record<string, unknown> | null;
  metadata: Record<string, unknown> | null;
  created_at: string;
}

const ACTION_LABEL: Record<string, string> = {
  'entries_and_documents.insert': 'Добавен запис',
  'entries_and_documents.update': 'Редактиран запис',
  'entries_and_documents.delete': 'Изтрит запис',
  'organizations.insert': 'Създадена организация',
  'organizations.update': 'Променени настройки',
  'organization_members.insert': 'Добавен член',
  'report.exported': 'Експорт на отчет',
};

export default async function VatPage({ searchParams }: { searchParams: Search }) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect('/app');

  const org = await getCurrentOrganization(supabase, user.id);
  if (!org) redirect('/app');

  const params = await searchParams;
  const period = ['calendar', 'rolling', 'all'].includes(params.period ?? '') ? params.period! : 'rolling';
  const status = ['confirmed', 'ai_draft', 'rejected'].includes(params.status ?? '') ? params.status! : 'all';
  const type = ['income', 'document', 'expense'].includes(params.type ?? '') ? params.type! : 'all';
  const q = (params.q ?? '').replace(/[,()%*\\]/g, ' ').trim().slice(0, 100);

  const asOf = todayInSofia();
  const windows = vatWindows(asOf);
  const calcFrom = windows.rolling12m.from < windows.calendarYear.from ? windows.rolling12m.from : windows.calendarYear.from;

  // 1) Данни за изчислението: потвърдени приходи в обединения прозорец.
  const calcQuery = supabase
    .from('entries_and_documents')
    .select('id, entry_type, status, tax_event_date, amount_eur, amount_bgn')
    .eq('organization_id', org.id)
    .eq('entry_type', 'income')
    .eq('status', 'confirmed')
    .gte('tax_event_date', calcFrom)
    .lte('tax_event_date', asOf)
    .returns<VatEntry[]>();

  // 2) Детайлен списък с филтри.
  let listQuery = supabase
    .from('entries_and_documents')
    .select('id, entry_type, status, source, tax_event_date, amount_eur, amount_bgn, counterparty_name, description, document_number')
    .eq('organization_id', org.id)
    .order('tax_event_date', { ascending: false, nullsFirst: false })
    .limit(500);
  if (period === 'calendar') listQuery = listQuery.gte('tax_event_date', windows.calendarYear.from).lte('tax_event_date', asOf);
  if (period === 'rolling') listQuery = listQuery.gte('tax_event_date', windows.rolling12m.from).lte('tax_event_date', asOf);
  if (status !== 'all') listQuery = listQuery.eq('status', status);
  if (type !== 'all') listQuery = listQuery.eq('entry_type', type);
  if (q) listQuery = listQuery.or(`counterparty_name.ilike.%${q}%,description.ilike.%${q}%,document_number.ilike.%${q}%`);

  // 3) Последни действия (одит) — видими за owner/accountant.
  const auditQuery = supabase
    .from('audit_logs')
    .select('id, action, actor_id, entity_id, diff, metadata, created_at')
    .eq('organization_id', org.id)
    .order('created_at', { ascending: false })
    .limit(12)
    .returns<AuditRow[]>();

  const [trial, { data: calcRows }, { data: listRows }, { data: audit }] = await Promise.all([
    getTrialState(supabase, user),
    calcQuery,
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
  const listTotalEur = rows.reduce((s, r) => s + Number(r.amount_eur ?? 0), 0);
  const listTotalBgn = rows.reduce((s, r) => s + Number(r.amount_bgn ?? 0), 0);
  const select = 'rounded-lg border border-slate-300 px-2 py-1.5 text-sm';

  return (
    <ConversionProvider initialReason={trial.status === 'trial_expired' ? 'trial_expired' : null}>
      <main className="mx-auto max-w-6xl space-y-4 px-4 py-6">
        <header className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <Link href="/app" className="text-sm text-teal-700 hover:underline">
              ← Табло
            </Link>
            <h1 className="text-xl font-semibold text-slate-900">ДДС праг · {org.name}</h1>
            <p className="text-sm text-slate-500">
              Към {formatDate(asOf)} · праг {formatMoney(tracking.thresholdEur, 'EUR')} ({formatMoney(tracking.thresholdBgn, 'BGN')}) ·
              курс 1 EUR = {tracking.rate} BGN
            </p>
          </div>
        </header>

        {params.saved ? (
          <div className="rounded-xl border border-teal-200 bg-teal-50 px-4 py-2 text-sm text-teal-900">Промените са запазени.</div>
        ) : null}

        <TrialBanner trial={trial} />
        <VatAlert tracking={tracking} isVatRegistered={org.is_vat_registered} />

        <div className="grid gap-4 md:grid-cols-2">
          <VatProgressCard
            title="Текуща календарна година"
            period={tracking.calendarYear}
            thresholdEur={tracking.thresholdEur}
            thresholdBgn={tracking.thresholdBgn}
            testId="vat-calendar"
          />
          <VatProgressCard
            title="Последни 12 месеца (плъзгащи)"
            period={tracking.rolling12m}
            thresholdEur={tracking.thresholdEur}
            thresholdBgn={tracking.thresholdBgn}
            testId="vat-rolling"
          />
        </div>

        <VatDisclaimer />

        {canWrite || trial.isGuest ? <EntryForm organizationId={org.id} readOnly={!canWrite} /> : null}

        <section className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <h2 className="text-sm font-semibold text-slate-900">Приходи и документи</h2>
            <form method="get" className="flex flex-wrap items-end gap-2 text-sm">
              <select name="period" defaultValue={period} className={select} aria-label="Период">
                <option value="rolling">Последни 12 месеца</option>
                <option value="calendar">Текуща година</option>
                <option value="all">Всички дати</option>
              </select>
              <select name="status" defaultValue={status} className={select} aria-label="Статус">
                <option value="all">Всички статуси</option>
                <option value="confirmed">Потвърдени</option>
                <option value="ai_draft">AI чернови</option>
                <option value="rejected">Отхвърлени</option>
              </select>
              <select name="type" defaultValue={type} className={select} aria-label="Вид">
                <option value="all">Всички видове</option>
                <option value="income">Приходи</option>
                <option value="document">Документи</option>
                <option value="expense">Разходи</option>
              </select>
              <input name="q" defaultValue={q} placeholder="Контрагент, № или описание" className={`${select} w-56`} />
              <button className="rounded-lg bg-slate-900 px-3 py-1.5 text-white hover:bg-slate-700">Филтрирай</button>
              <Link href="/app/vat" className="px-1 py-1.5 text-slate-500 hover:text-slate-900">
                Изчисти
              </Link>
            </form>
          </div>

          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-sm" data-testid="vat-entries">
              <thead className="text-xs text-slate-500">
                <tr>
                  <th className="py-2">Дата</th>
                  <th>Вид</th>
                  <th>Статус</th>
                  <th>Контрагент / описание</th>
                  <th className="text-right">EUR</th>
                  <th className="text-right">BGN</th>
                  <th className="text-center">Год.</th>
                  <th className="text-center">12 м.</th>
                  {canWrite ? <th className="text-right">Действия</th> : null}
                </tr>
              </thead>
              <tbody>
                {rows.map((e) => {
                  const countable = isCountable(e);
                  const inYear = countable && inWindow(e.tax_event_date, tracking.calendarYear);
                  const inRolling = countable && inWindow(e.tax_event_date, tracking.rolling12m);
                  return (
                    <tr key={e.id} className={`border-t border-slate-100 ${countable ? '' : 'text-slate-400'}`}>
                      <td className="py-1.5 whitespace-nowrap">{formatDate(e.tax_event_date)}</td>
                      <td>{ENTRY_TYPE_LABEL[e.entry_type as EntryType] ?? e.entry_type}</td>
                      <td>
                        {ENTRY_STATUS_LABEL[e.status as EntryStatus] ?? e.status}
                        {e.source === 'ai' ? <span className="ml-1 text-xs text-violet-600">AI</span> : null}
                      </td>
                      <td className="max-w-xs truncate">
                        {e.counterparty_name ?? '—'}
                        {e.document_number ? <span className="text-slate-400"> · № {e.document_number}</span> : null}
                        {e.description ? <span className="block truncate text-xs text-slate-500">{e.description}</span> : null}
                      </td>
                      <td className="text-right whitespace-nowrap">{e.amount_eur != null ? formatMoney(Number(e.amount_eur), 'EUR') : '—'}</td>
                      <td className="text-right whitespace-nowrap">{e.amount_bgn != null ? formatMoney(Number(e.amount_bgn), 'BGN') : '—'}</td>
                      <td className="text-center" title={inYear ? 'Брои се за годината' : 'Не се брои'}>{inYear ? '✓' : '–'}</td>
                      <td className="text-center" title={inRolling ? 'Брои се за 12 месеца' : 'Не се брои'}>{inRolling ? '✓' : '–'}</td>
                      {canWrite ? (
                        <td className="space-x-3 text-right whitespace-nowrap">
                          {e.status === 'ai_draft' && e.source === 'ai' ? (
                            <Link href={`/app/ai?draft=${e.id}`} className="text-violet-700 hover:underline">
                              Прегледай
                            </Link>
                          ) : (
                            <Link href={`/app/entries/${e.id}/edit`} className="text-teal-700 hover:underline">
                              Редактирай
                            </Link>
                          )}
                          <DeleteEntryButton id={e.id} label={e.counterparty_name ?? formatDate(e.tax_event_date)} />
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
                      {rows.length} записа във филтъра (вкл. такива, които не се броят в оборота)
                    </td>
                    <td className="text-right">{formatMoney(listTotalEur, 'EUR')}</td>
                    <td className="text-right">{formatMoney(listTotalBgn, 'BGN')}</td>
                    <td colSpan={canWrite ? 3 : 2} />
                  </tr>
                </tfoot>
              ) : null}
            </table>
            {rows.length === 0 ? <p className="mt-2 text-sm text-slate-500">Няма записи за избрания филтър.</p> : null}
          </div>
          <p className="mt-2 text-xs text-slate-500">
            В оборота се броят само <strong>потвърдени приходи</strong> по дата на данъчното събитие. Сивите редове не се
            броят.
          </p>
        </section>

        {audit && audit.length > 0 ? (
          <section className="rounded-xl border border-slate-200 bg-white p-4" data-testid="audit-log">
            <h2 className="text-sm font-semibold text-slate-900">Последни действия (одит)</h2>
            <ul className="mt-2 divide-y divide-slate-100 text-sm">
              {audit.map((a) => {
                const changed =
                  a.action.endsWith('.update') && a.diff ? Object.keys(a.diff).filter((k) => k !== 'updated_at') : [];
                return (
                  <li key={a.id} className="flex flex-wrap justify-between gap-2 py-1.5">
                    <span>
                      {ACTION_LABEL[a.action] ?? a.action}
                      {changed.length > 0 ? <span className="text-xs text-slate-500"> · {changed.join(', ')}</span> : null}
                    </span>
                    <span className="text-xs text-slate-500">
                      {a.actor_id === user.id ? 'ти' : a.actor_id ? 'друг потребител' : 'система'} ·{' '}
                      {new Date(a.created_at).toLocaleString('bg-BG', { timeZone: 'Europe/Sofia' })}
                    </span>
                  </li>
                );
              })}
            </ul>
          </section>
        ) : null}
      </main>
    </ConversionProvider>
  );
}
