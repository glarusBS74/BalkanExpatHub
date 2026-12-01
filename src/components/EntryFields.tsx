import { ENTRY_STATUSES, ENTRY_STATUS_LABEL, ENTRY_TYPES, ENTRY_TYPE_LABEL } from '@/lib/entries';

// Полетата на запис — общи за добавяне и редакция (без hooks → ползва се и
// от Server, и от Client компоненти).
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
}

const input =
  'w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none disabled:bg-slate-100';

export function EntryFields({
  defaults = {},
  disabled = false,
  withStatus = false,
}: {
  defaults?: EntryDefaults;
  disabled?: boolean;
  withStatus?: boolean;
}) {
  const today = new Date().toISOString().slice(0, 10);
  return (
    <div className="grid gap-2 sm:grid-cols-4">
      <label className="text-xs text-slate-600">
        Вид
        <select name="entry_type" defaultValue={defaults.entry_type ?? 'income'} className={input} disabled={disabled}>
          {ENTRY_TYPES.map((t) => (
            <option key={t} value={t}>
              {ENTRY_TYPE_LABEL[t]}
            </option>
          ))}
        </select>
      </label>
      <label className="text-xs text-slate-600">
        Сума
        <input
          name="amount"
          inputMode="decimal"
          required
          placeholder="напр. 2500"
          defaultValue={defaults.amount}
          className={input}
          disabled={disabled}
        />
      </label>
      <label className="text-xs text-slate-600">
        Валута
        <select name="currency" defaultValue={defaults.currency ?? 'EUR'} className={input} disabled={disabled}>
          <option value="EUR">EUR</option>
          <option value="BGN">BGN</option>
        </select>
      </label>
      <label className="text-xs text-slate-600">
        Дата на данъчно събитие
        <input
          name="tax_event_date"
          type="date"
          required
          defaultValue={defaults.tax_event_date ?? today}
          className={input}
          disabled={disabled}
        />
      </label>
      <label className="text-xs text-slate-600">
        Контрагент
        <input name="counterparty_name" defaultValue={defaults.counterparty_name ?? ''} className={input} disabled={disabled} />
      </label>
      <label className="text-xs text-slate-600">
        № документ
        <input name="document_number" defaultValue={defaults.document_number ?? ''} className={input} disabled={disabled} />
      </label>
      <label className="text-xs text-slate-600">
        Дата на издаване
        <input name="issue_date" type="date" defaultValue={defaults.issue_date ?? ''} className={input} disabled={disabled} />
      </label>
      {withStatus ? (
        <label className="text-xs text-slate-600">
          Статус
          <select name="status" defaultValue={defaults.status ?? 'confirmed'} className={input} disabled={disabled}>
            {ENTRY_STATUSES.map((s) => (
              <option key={s} value={s}>
                {ENTRY_STATUS_LABEL[s]}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      <label className="text-xs text-slate-600 sm:col-span-4">
        Описание
        <input name="description" defaultValue={defaults.description ?? ''} className={input} disabled={disabled} />
      </label>
    </div>
  );
}
