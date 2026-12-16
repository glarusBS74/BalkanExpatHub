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
import { CheckCircle2, Pencil, Search, Sparkles } from 'lucide-react';
import { ArrowRight, Badge, Button, ButtonLink, Card, CardTitle, Notice, PageHeader, cx, fieldClass } from '@/components/ui';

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
  // Компактни полета за филтъра (без w-full/mt от общия клас)
  const select = cx(fieldClass.replace('mt-1.5 block h-12 w-full', 'h-11 w-auto'), 'cursor-pointer text-sm');
  const L = t.vat.list;

  return (
    <>
      <PageHeader
        title={fmt(t.vat.title, { org: org.name })}
        subtitle={fmt(t.vat.subtitle, {
          date: formatDate(asOf, locale),
          eur: money(tracking.thresholdEur, 'EUR'),
          bgn: money(tracking.thresholdBgn, 'BGN'),
          rate: tracking.rate,
        })}
      />

      {params.saved ? (
        <Notice tone="success" icon={<CheckCircle2 aria-hidden="true" className="h-5 w-5" />}>
          {t.vat.saved}
        </Notice>
      ) : null}

      <VatAlert tracking={tracking} isVatRegistered={org.is_vat_registered} />

      <div className="grid gap-5 md:grid-cols-2">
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
        <Notice tone="ai" icon={<Sparkles aria-hidden="true" className="h-5 w-5 text-olive" />}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p>
              <span className="font-semibold">{t.vat.pending.title}:</span>{' '}
              {plural(locale, pendingCount, t.vat.pending.text, { amount: money(pendingEur, 'EUR') })}
            </p>
            <ButtonLink href="/app/ai" variant="secondary" size="sm" className="group/link">
              {t.vat.pending.link.replace(' →', '')}
              <ArrowRight />
            </ButtonLink>
          </div>
        </Notice>
      ) : null}

      <VatDisclaimer />

      {org.role !== 'viewer' ? <EntryForm organizationId={org.id} readOnly={!canWrite} /> : null}

      <Card>
        <div className="flex flex-wrap items-end justify-between gap-4">
          <CardTitle>{L.title}</CardTitle>
          <form method="get" className="flex flex-wrap items-center gap-2 text-sm">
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
            <label className="relative">
              <Search aria-hidden="true" className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
              <input name="q" defaultValue={q} placeholder={L.searchPlaceholder} aria-label={L.searchPlaceholder} className={cx(select.replace('w-auto', 'w-60'), 'cursor-text pl-10')} />
            </label>
            <Button type="submit" variant="secondary" className="h-11">
              {t.common.filter}
            </Button>
            <ButtonLink href="/app/vat" variant="quiet" className="h-11">
              {t.common.clear}
            </ButtonLink>
          </form>
        </div>

        <div className="-mx-2 mt-5 overflow-x-auto">
          <table className="w-full min-w-[720px] text-left text-sm" data-testid="vat-entries">
            <thead className="text-xs font-semibold uppercase tracking-wide text-muted">
              <tr>
                <th className="px-2 py-2">{L.colDate}</th>
                <th className="px-2">{L.colType}</th>
                <th className="px-2">{L.colStatus}</th>
                <th className="px-2">{L.colParty}</th>
                <th className="px-2 text-right">EUR</th>
                <th className="px-2 text-right">BGN</th>
                <th className="px-2 text-center">{L.colYear}</th>
                <th className="px-2 text-center">{L.colRolling}</th>
                {canWrite ? <th className="px-2 text-right">{L.colActions}</th> : null}
              </tr>
            </thead>
            <tbody>
              {rows.map((e) => {
                const countable = isCountable(e);
                const inYear = countable && inWindow(e.tax_event_date, tracking.calendarYear);
                const inRolling = countable && inWindow(e.tax_event_date, tracking.rolling12m);
                const tick = (on: boolean, title: string) => (
                  <span title={title} className={cx('inline-grid h-6 w-6 place-items-center rounded-full text-xs', on ? 'bg-sage-soft text-forest' : 'text-line')}>
                    {on ? <CheckCircle2 aria-hidden="true" className="h-4 w-4" /> : '–'}
                    <span className="sr-only">{title}</span>
                  </span>
                );
                return (
                  <tr
                    key={e.id}
                    className={cx('border-t border-line/70 transition-colors duration-200 hover:bg-white/70', countable ? '' : 'text-muted')}
                  >
                    <td className="whitespace-nowrap px-2 py-3">{formatDate(e.tax_event_date, locale)}</td>
                    <td className="px-2">{t.entry.types[e.entry_type as EntryType] ?? e.entry_type}</td>
                    <td className="px-2">
                      <span className="flex flex-wrap items-center gap-1">
                        <Badge tone={e.status === 'confirmed' ? 'olive' : e.status === 'ai_draft' ? 'ochre' : 'neutral'}>
                          {t.entry.statuses[e.status as EntryStatus] ?? e.status}
                        </Badge>
                        {e.source === 'ai' ? <Badge tone="neutral">AI</Badge> : null}
                        {e.entry_type === 'income' && e.counts_toward_vat === false ? <Badge tone="neutral">{L.excluded}</Badge> : null}
                      </span>
                    </td>
                    <td className="max-w-xs px-2">
                      <span className="block truncate font-semibold text-ink">
                        {e.counterparty_name ?? '—'}
                        {e.document_number ? <span className="font-normal text-muted"> · № {e.document_number}</span> : null}
                      </span>
                      {e.description ? <span className="block truncate text-xs text-muted">{e.description}</span> : null}
                    </td>
                    <td className="whitespace-nowrap px-2 text-right font-semibold tabular-nums">
                      {e.amount_eur != null ? money(Number(e.amount_eur), 'EUR') : '—'}
                    </td>
                    <td className="whitespace-nowrap px-2 text-right tabular-nums">{e.amount_bgn != null ? money(Number(e.amount_bgn), 'BGN') : '—'}</td>
                    <td className="px-2 text-center">{tick(inYear, inYear ? L.countedYear : L.notCounted)}</td>
                    <td className="px-2 text-center">{tick(inRolling, inRolling ? L.countedRolling : L.notCounted)}</td>
                    {canWrite ? (
                      <td className="whitespace-nowrap px-2">
                        <span className="flex items-center justify-end gap-1">
                          {e.status === 'ai_draft' && e.source === 'ai' ? (
                            <ButtonLink href={`/app/ai?draft=${e.id}`} variant="ghost" size="sm">
                              <Sparkles aria-hidden="true" className="h-4 w-4" />
                              {t.common.review}
                            </ButtonLink>
                          ) : (
                            <ButtonLink
                              href={`/app/entries/${e.id}/edit`}
                              variant="ghost"
                              size="sm"
                              aria-label={`${t.common.edit}: ${e.counterparty_name ?? formatDate(e.tax_event_date, locale)}`}
                            >
                              <Pencil aria-hidden="true" className="h-4 w-4" />
                              <span className="hidden xl:inline">{t.common.edit}</span>
                            </ButtonLink>
                          )}
                          <DeleteEntryButton id={e.id} label={e.counterparty_name ?? formatDate(e.tax_event_date, locale)} />
                        </span>
                      </td>
                    ) : null}
                  </tr>
                );
              })}
            </tbody>
            {rows.length > 0 ? (
              <tfoot className="border-t-2 border-line text-xs text-muted">
                <tr>
                  <td colSpan={4} className="px-2 py-3">
                    {plural(locale, rows.length, L.footer)}
                  </td>
                  <td className="whitespace-nowrap px-2 text-right font-semibold tabular-nums text-ink">{money(listTotalEur, 'EUR')}</td>
                  <td className="whitespace-nowrap px-2 text-right tabular-nums">{money(listTotalBgn, 'BGN')}</td>
                  <td colSpan={canWrite ? 3 : 2} />
                </tr>
              </tfoot>
            ) : null}
          </table>
          {rows.length === 0 ? (
            <p className="mx-2 mt-2 rounded-2xl border border-dashed border-sage/70 px-4 py-8 text-center text-sm text-muted">{L.empty}</p>
          ) : null}
        </div>
        <p className="mt-4 text-xs leading-relaxed text-muted">{L.note}</p>
      </Card>

      {audit && audit.length > 0 ? (
        <Card data-testid="audit-log">
          <CardTitle>{t.vat.audit.title}</CardTitle>
          <ol className="relative mt-4 space-y-1 border-l-2 border-sage-soft pl-5">
            {audit.map((a) => {
              const changed = a.action.endsWith('.update') && a.diff ? Object.keys(a.diff).filter((k) => k !== 'updated_at') : [];
              return (
                <li key={a.id} className="relative flex flex-wrap justify-between gap-2 py-1.5 text-sm">
                  <span aria-hidden="true" className="absolute -left-[27px] top-3 h-3 w-3 rounded-full border-2 border-paper bg-sage" />
                  <span className="text-ink">
                    {t.vat.audit.actions[a.action] ?? a.action}
                    {changed.length > 0 ? <span className="text-xs text-muted"> · {changed.join(', ')}</span> : null}
                  </span>
                  <span className="text-xs text-muted">
                    {a.actor_id === user.id ? t.vat.audit.you : a.actor_id ? t.vat.audit.otherUser : t.vat.audit.system} ·{' '}
                    {formatDateTime(a.created_at, locale)}
                  </span>
                </li>
              );
            })}
          </ol>
        </Card>
      ) : null}
    </>
  );
}
