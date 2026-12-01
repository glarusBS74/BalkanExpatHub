import { createClient } from '@/lib/supabase/server';
import { jsonError } from '@/lib/http';

// GET /api/export → CSV с записите. Само за регистрирани потребители.
export async function GET() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return jsonError(401, 'no_session', 'Няма активна сесия.');
  if (user.is_anonymous) return jsonError(403, 'signup_required', 'Експортът е наличен след регистрация.');

  const { data, error } = await supabase
    .from('entries_and_documents')
    .select('tax_event_date, issue_date, entry_type, status, counterparty_name, description, amount_eur, amount_bgn')
    .order('tax_event_date', { ascending: false, nullsFirst: false });
  if (error) return jsonError(500, 'export_failed', 'Експортът не успя.');

  const header = ['Дата данъчно събитие', 'Дата издаване', 'Вид', 'Статус', 'Контрагент', 'Описание', 'EUR', 'BGN'];
  const esc = (v: unknown) => {
    const s = v == null ? '' : String(v);
    // защита от CSV/формула инжекция (отрицателните числа — кредитни известия — остават числа)
    const safe = /^[=+\-@]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s) ? `'${s}` : s;
    return `"${safe.replace(/"/g, '""')}"`;
  };
  const rows = (data ?? []).map((r) =>
    [r.tax_event_date, r.issue_date, r.entry_type, r.status, r.counterparty_name, r.description, r.amount_eur, r.amount_bgn]
      .map(esc)
      .join(','),
  );
  const csv = '﻿' + [header.map(esc).join(','), ...rows].join('\r\n');

  // Одит: кой и кога е експортирал отчет.
  const { error: auditError } = await supabase.rpc('log_audit_event', {
    p_action: 'report.exported',
    p_metadata: { format: 'csv', rows: rows.length },
  });
  if (auditError) console.error('audit log for export failed', auditError);

  return new Response(csv, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="balkanexpathub-${new Date().toISOString().slice(0, 10)}.csv"`,
    },
  });
}
