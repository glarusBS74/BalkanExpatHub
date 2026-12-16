'use client';

import { ENTRY_STATUSES, ENTRY_TYPES } from '@/lib/entries';
import { useI18n } from '@/i18n/client';

// Полетата на запис — общи за добавяне, редакция и преглед на AI чернова.
export interface EntryDefaults {
  entry_type?: string;
  status?: string;
  amount?: string;
  currency?: 'EUR' | 'BGN';
  tax_event_date?: string;
  issue_date?: string | null;
  document_number?: string | null;
  counterparty_name?: string | null;
  description?: string | null;
  counts_toward_vat?: boolean;
}

const input =
  'w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none disabled:bg-slate-100';

function todayLocal(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function EntryFields({
  defaults = {},
  disabled = false,
  withStatus = false,
}: {
  defaults?: EntryDefaults;
  disabled?: boolean;
  withStatus?: boolean;
}) {
  const { t } = useI18n();
  const f = t.entry.fields;

  return (
    <div className="grid gap-2 sm:grid-cols-4">
      <label className="text-xs text-slate-600">
        {f.type}
        <select name="entry_type" defaultValue={defaults.entry_type ?? 'income'} className={input} disabled={disabled}>
          {ENTRY_TYPES.map((type) => (
            <option key={type} value={type}>
              {t.entry.types[type]}
            </option>
          ))}
        </select>
      </label>
      <label className="text-xs text-slate-600">
        {f.amount}
        <input
          name="amount"
          inputMode="decimal"
          required
          autoComplete="off"
          placeholder={f.amountPlaceholder}
          defaultValue={defaults.amount}
          className={input}
          disabled={disabled}
        />
      </label>
      <label className="text-xs text-slate-600">
        {f.currency}
        <select name="currency" defaultValue={defaults.currency ?? 'EUR'} className={input} disabled={disabled}>
          <option value="EUR">EUR</option>
          <option value="BGN">BGN</option>
        </select>
      </label>
      <label className="text-xs text-slate-600">
        {f.taxDate}
        <input
          name="tax_event_date"
          type="date"
          required
          defaultValue={defaults.tax_event_date ?? todayLocal()}
          className={input}
          disabled={disabled}
        />
      </label>
      <label className="text-xs text-slate-600">
        {f.counterparty}
        <input name="counterparty_name" defaultValue={defaults.counterparty_name ?? ''} className={input} disabled={disabled} />
      </label>
      <label className="text-xs text-slate-600">
        {f.docNumber}
        <input name="document_number" defaultValue={defaults.document_number ?? ''} className={input} disabled={disabled} />
      </label>
      <label className="text-xs text-slate-600">
        {f.issueDate}
        <input name="issue_date" type="date" defaultValue={defaults.issue_date ?? ''} className={input} disabled={disabled} />
      </label>
      {withStatus ? (
        <label className="text-xs text-slate-600">
          {f.status}
          <select name="status" defaultValue={defaults.status ?? 'confirmed'} className={input} disabled={disabled}>
            {ENTRY_STATUSES.map((s) => (
              <option key={s} value={s}>
                {t.entry.statuses[s]}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      <label className="text-xs text-slate-600 sm:col-span-4">
        {f.description}
        <input name="description" defaultValue={defaults.description ?? ''} className={input} disabled={disabled} />
      </label>
      <div className="sm:col-span-4">
        {/* скритото „false“ гарантира стойност, когато отметката е махната */}
        <input type="hidden" name="counts_toward_vat" value="false" />
        <label className="inline-flex items-start gap-2 text-sm text-slate-700">
          <input
            type="checkbox"
            name="counts_toward_vat"
            value="true"
            defaultChecked={defaults.counts_toward_vat ?? true}
            disabled={disabled}
            className="mt-0.5 h-4 w-4 accent-teal-700"
          />
          <span>
            {f.countsToward}
            <span className="block text-xs text-slate-500">{f.countsTowardHint}</span>
          </span>
        </label>
      </div>
    </div>
  );
}
