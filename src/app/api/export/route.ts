import { getSessionUser, getSupabase } from '@/lib/session.server';
import { getCurrentOrganization } from '@/lib/org.server';
import { getI18n } from '@/i18n/server';
import { jsonError } from '@/lib/http';
import type { EntryStatus, EntryType } from '@/lib/entries';

interface Row {
  tax_event_date: string | null;
  issue_date: string | null;
  entry_type: EntryType;
  status: EntryStatus;
  counts_toward_vat: boolean;
  counterparty_name: string | null;
  document_number: string | null;
  description: string | null;
  amount_eur: string | null;
  amount_bgn: string | null;
}

// GET /api/export → CSV със записите на текущия бизнес профил, на езика на
// интерфейса и с дисклеймър. Само за регистрирани потребители; записва се в одита.
export async function GET() {
  const [user, org, { t }] = await Promise.all([getSessionUser(), getCurrentOrganization(), getI18n()]);
  if (!user) return jsonError(401, 'no_session', 'No active session.');
  if (user.isAnonymous) return jsonError(403, 'signup_required', 'Export requires an account.');
  if (!org) return jsonError(400, 'no_organization', 'No business profile.');

  const supabase = await getSupabase();
  const { data, error } = await supabase
    .from('entries_and_documents')
    .select('tax_event_date, issue_date, entry_type, status, counts_toward_vat, counterparty_name, document_number, description, amount_eur, amount_bgn')
    .eq('organization_id', org.id)
    .order('tax_event_date', { ascending: false, nullsFirst: false })
    .returns<Row[]>();
  if (error) return jsonError(500, 'export_failed', 'Export failed.');

  const esc = (v: unknown) => {
    const s = v == null ? '' : String(v);
    // защита от CSV/формула инжекция (отрицателните числа — кредитни известия — остават числа)
    const safe = /^[=+\-@]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s) ? `'${s}` : s;
    return `"${safe.replace(/"/g, '""')}"`;
  };
  const rows = (data ?? []).map((r) =>
    [
      r.tax_event_date,
      r.issue_date,
      t.entry.types[r.entry_type] ?? r.entry_type,
      t.entry.statuses[r.status] ?? r.status,
      r.entry_type === 'income' ? (r.counts_toward_vat ? t.common.yes : t.common.no) : '',
      r.counterparty_name,
      r.document_number,
      r.description,
      r.amount_eur,
      r.amount_bgn,
    ]
      .map(esc)
      .join(','),
  );
  const csv = '﻿' + [esc(org.name), esc(t.export.disclaimer), '', t.export.headers.map(esc).join(','), ...rows].join('\r\n');

  // Одит: кой и кога е експортирал отчет.
  const { error: auditError } = await supabase.rpc('log_audit_event', {
    p_action: 'report.exported',
    p_organization_id: org.id,
    p_metadata: { format: 'csv', rows: rows.length },
  });
  if (auditError) console.error('audit log for export failed', auditError);

  const safeName = org.name.replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '').slice(0, 40) || 'export';
  return new Response(csv, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="balkanexpathub-${encodeURIComponent(safeName)}-${new Date().toISOString().slice(0, 10)}.csv"`,
      'Cache-Control': 'private, no-store',
    },
  });
}
