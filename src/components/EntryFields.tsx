'use client';

import { ENTRY_STATUSES, ENTRY_TYPES } from '@/lib/entries';
import { useI18n } from '@/i18n/client';
import { cx, fieldClass, labelClass } from '@/components/ui';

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

function todayLocal(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Сегментиран избор (радио бутони като „хапчета“). */
function Segmented({
  name,
  options,
  defaultValue,
  disabled,
}: {
  name: string;
  options: Array<{ value: string; label: string }>;
  defaultValue: string;
  disabled?: boolean;
}) {
  return (
    <div className="mt-1.5 flex h-12 gap-1 rounded-xl border border-line bg-white/70 p-1">
      {options.map((o) => (
        <label key={o.value} className="relative flex-1">
          <input
            type="radio"
            name={name}
            value={o.value}
            defaultChecked={o.value === defaultValue}
            disabled={disabled}
            className="peer sr-only"
          />
          <span
            className={cx(
              'flex h-full cursor-pointer items-center justify-center rounded-lg px-2 text-sm font-semibold text-muted',
              'transition-all duration-300 ease-out-soft hover:bg-sage-soft/60 hover:text-forest',
              'peer-checked:bg-olive peer-checked:text-white peer-checked:shadow-soft',
              'peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-olive',
              'peer-disabled:cursor-not-allowed peer-disabled:opacity-60',
            )}
          >
            {o.label}
          </span>
        </label>
      ))}
    </div>
  );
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
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      <div className="sm:col-span-2 lg:col-span-2">
        <span className={labelClass}>{f.type}</span>
        <Segmented
          name="entry_type"
          defaultValue={defaults.entry_type ?? 'income'}
          disabled={disabled}
          options={ENTRY_TYPES.map((type) => ({ value: type, label: t.entry.types[type] }))}
        />
      </div>
      <label className={labelClass}>
        {f.amount}
        <input
          name="amount"
          inputMode="decimal"
          required
          autoComplete="off"
          placeholder={f.amountPlaceholder}
          defaultValue={defaults.amount}
          className={cx(fieldClass, 'text-lg font-semibold tabular-nums')}
          disabled={disabled}
        />
      </label>
      <div>
        <span className={labelClass}>{f.currency}</span>
        <Segmented
          name="currency"
          defaultValue={defaults.currency ?? 'EUR'}
          disabled={disabled}
          options={[
            { value: 'EUR', label: '€ EUR' },
            { value: 'BGN', label: 'лв BGN' },
          ]}
        />
      </div>
      <label className={labelClass}>
        {f.taxDate}
        <input
          name="tax_event_date"
          type="date"
          required
          defaultValue={defaults.tax_event_date ?? todayLocal()}
          className={fieldClass}
          disabled={disabled}
        />
      </label>
      <label className={labelClass}>
        {f.counterparty}
        <input name="counterparty_name" autoComplete="organization" defaultValue={defaults.counterparty_name ?? ''} className={fieldClass} disabled={disabled} />
      </label>
      <label className={labelClass}>
        {f.docNumber}
        <input name="document_number" defaultValue={defaults.document_number ?? ''} className={fieldClass} disabled={disabled} />
      </label>
      <label className={labelClass}>
        {f.issueDate}
        <input name="issue_date" type="date" defaultValue={defaults.issue_date ?? ''} className={fieldClass} disabled={disabled} />
      </label>
      {withStatus ? (
        <label className={labelClass}>
          {f.status}
          <select name="status" defaultValue={defaults.status ?? 'confirmed'} className={cx(fieldClass, 'cursor-pointer')} disabled={disabled}>
            {ENTRY_STATUSES.map((s) => (
              <option key={s} value={s}>
                {t.entry.statuses[s]}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      <label className={cx(labelClass, withStatus ? 'sm:col-span-2 lg:col-span-3' : 'sm:col-span-2 lg:col-span-4')}>
        {f.description}
        <input name="description" defaultValue={defaults.description ?? ''} className={fieldClass} disabled={disabled} />
      </label>

      <div className="sm:col-span-2 lg:col-span-4">
        {/* скритото „false“ гарантира стойност, когато плъзгачът е изключен */}
        <input type="hidden" name="counts_toward_vat" value="false" />
        <label className="group flex cursor-pointer items-start gap-3 rounded-2xl border border-line bg-white/50 px-4 py-3 transition-colors duration-300 hover:border-sage hover:bg-white/80">
          <span className="relative mt-0.5 inline-flex shrink-0">
            <input
              type="checkbox"
              name="counts_toward_vat"
              value="true"
              defaultChecked={defaults.counts_toward_vat ?? true}
              disabled={disabled}
              className="peer sr-only"
            />
            <span className="h-7 w-12 rounded-full bg-line transition-colors duration-300 peer-checked:bg-olive peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-olive" />
            <span className="absolute left-1 top-1 h-5 w-5 rounded-full bg-white shadow-soft transition-transform duration-300 ease-spring peer-checked:translate-x-5" />
          </span>
          <span>
            <span className="block text-sm font-semibold text-forest">{f.countsToward}</span>
            <span className="block text-xs text-muted">{f.countsTowardHint}</span>
          </span>
        </label>
      </div>
    </div>
  );
}
