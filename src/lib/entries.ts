// Валидация на формата за приход/документ (добавяне и редакция).

export const ENTRY_TYPES = ['income', 'document', 'expense'] as const;
export const ENTRY_STATUSES = ['confirmed', 'ai_draft', 'rejected'] as const;
export type EntryType = (typeof ENTRY_TYPES)[number];
export type EntryStatus = (typeof ENTRY_STATUSES)[number];

/** Кодове за грешки — текстът идва от речника (entry.errors). */
export type EntryFormError =
  | 'invalid_type'
  | 'invalid_status'
  | 'invalid_amount'
  | 'invalid_date'
  | 'invalid_issue_date';

export interface EntryInput {
  entry_type: EntryType;
  status: EntryStatus;
  original_currency: 'EUR' | 'BGN';
  amount_original: number;
  amount_eur: number | null;
  amount_bgn: number | null;
  tax_event_date: string;
  issue_date: string | null;
  document_number: string | null;
  counterparty_name: string | null;
  description: string | null;
  counts_toward_vat: boolean;
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const str = (fd: FormData, k: string, max: number) => String(fd.get(k) ?? '').trim().slice(0, max) || null;

export function parseEntryForm(fd: FormData, defaults: { status?: EntryStatus } = {}):
  | { ok: true; value: EntryInput }
  | { ok: false; code: EntryFormError } {
  const entryType = String(fd.get('entry_type') ?? 'income') as EntryType;
  const status = String(fd.get('status') ?? defaults.status ?? 'confirmed') as EntryStatus;
  const currency = fd.get('currency') === 'BGN' ? 'BGN' : 'EUR';
  const amount = Number(String(fd.get('amount') ?? '').replace(/\s/g, '').replace(',', '.'));
  const taxDate = String(fd.get('tax_event_date') ?? '');
  const issueDate = String(fd.get('issue_date') ?? '') || null;

  if (!ENTRY_TYPES.includes(entryType)) return { ok: false, code: 'invalid_type' };
  if (!ENTRY_STATUSES.includes(status)) return { ok: false, code: 'invalid_status' };
  if (!Number.isFinite(amount) || amount === 0 || Math.abs(amount) > 1e10) {
    return { ok: false, code: 'invalid_amount' };
  }
  if (!DATE_RE.test(taxDate)) return { ok: false, code: 'invalid_date' };
  if (issueDate && !DATE_RE.test(issueDate)) return { ok: false, code: 'invalid_issue_date' };

  const rounded = Math.round(amount * 100) / 100;
  return {
    ok: true,
    value: {
      entry_type: entryType,
      status,
      original_currency: currency,
      amount_original: rounded,
      // Другата валута се изчислява в базата по курса на организацията (1.95583).
      amount_eur: currency === 'EUR' ? rounded : null,
      amount_bgn: currency === 'BGN' ? rounded : null,
      tax_event_date: taxDate,
      issue_date: issueDate,
      document_number: str(fd, 'document_number', 100),
      counterparty_name: str(fd, 'counterparty_name', 200),
      description: str(fd, 'description', 1000),
      // checkbox + скрито поле „false“ → взима се последната стойност
      counts_toward_vat: fd.getAll('counts_toward_vat').map(String).pop() !== 'false',
    },
  };
}
