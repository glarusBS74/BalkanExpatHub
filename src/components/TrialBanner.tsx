'use client';

import type { TrialState } from '@/lib/trial';
import { useConversion } from '@/components/ConversionModal';
import { useI18n } from '@/i18n/client';
import { fmt, plural } from '@/i18n/format';

// Банер: оставащи дни, AI анализи и ръчни записи + предупреждение преди изтичане.
export function TrialBanner({ trial }: { trial: TrialState }) {
  const { t, locale } = useI18n();
  const { open } = useConversion();
  if (!trial.isGuest) return null;

  const expired = trial.status === 'trial_expired';
  const days = plural(locale, trial.daysLeft, t.trial.days);
  const tone = expired
    ? 'border-red-200 bg-red-50 text-red-900'
    : trial.showExpiryWarning
      ? 'border-amber-200 bg-amber-50 text-amber-900'
      : 'border-teal-200 bg-teal-50 text-teal-900';

  return (
    <div className={`rounded-xl border px-4 py-3 ${tone}`} role="status" data-testid="trial-banner">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="text-sm">
          {expired ? (
            <p className="font-medium">{t.trial.expired}</p>
          ) : (
            <p>
              <span className="font-medium">{t.trial.bannerLabel}</span>{' '}
              <strong data-testid="trial-days-left">{fmt(t.trial.daysLeft, { days })}</strong> ·{' '}
              <strong data-testid="trial-ai-left">{fmt(t.trial.aiLeft, { left: trial.aiRemaining, total: trial.aiLimit })}</strong> ·{' '}
              {fmt(t.trial.entriesLeft, { left: trial.manualRemaining, total: trial.manualLimit })}
            </p>
          )}
          {trial.showExpiryWarning ? (
            <p className="mt-1 font-medium" data-testid="trial-warning">
              ⚠ {trial.daysLeft <= 1 ? t.trial.expiresToday : fmt(t.trial.expiresIn, { days })}
            </p>
          ) : null}
          {trial.showExpiryWarning || expired ? <p className="mt-1">{t.trial.purgeNotice}</p> : null}
          {trial.status === 'ai_limit_reached' ? <p className="mt-1">{t.trial.aiExhausted}</p> : null}
        </div>
        <button
          onClick={() => open(expired ? 'trial_expired' : 'manual')}
          className="rounded-lg bg-teal-700 px-3 py-1.5 text-sm font-medium text-white hover:bg-teal-800"
        >
          {t.common.createAccount}
        </button>
      </div>
    </div>
  );
}
