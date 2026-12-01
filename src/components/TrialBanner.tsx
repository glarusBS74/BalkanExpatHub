'use client';

import { pluralDays, type TrialState } from '@/lib/trial';
import { useConversion } from '@/components/ConversionModal';

// Банер: оставащи дни, AI анализи и ръчни записи + предупреждение преди изтичане.
export function TrialBanner({ trial }: { trial: TrialState }) {
  const { open } = useConversion();
  if (!trial.isGuest) return null;

  const expired = trial.status === 'trial_expired';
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
            <p className="font-medium">Пробният период изтече. Данните ти са запазени само за четене.</p>
          ) : (
            <p>
              <span className="font-medium">Пробен режим:</span> остават{' '}
              <strong data-testid="trial-days-left">{pluralDays(trial.daysLeft)}</strong> ·{' '}
              AI анализи: <strong data-testid="trial-ai-left">{trial.aiRemaining} от {trial.aiLimit}</strong> ·{' '}
              ръчни записи: <strong>{trial.manualRemaining} от {trial.manualLimit}</strong>
            </p>
          )}
          {trial.showExpiryWarning ? (
            <p className="mt-1 font-medium" data-testid="trial-warning">
              ⚠ Пробният период изтича {trial.daysLeft === 1 ? 'днес' : `след ${pluralDays(trial.daysLeft)}`}.
              Създай акаунт, за да не загубиш достъп до данните си.
            </p>
          ) : null}
          {trial.status === 'ai_limit_reached' ? (
            <p className="mt-1">Безплатните AI анализи са изчерпани — ръчните записи все още работят.</p>
          ) : null}
        </div>
        <button
          onClick={() => open(expired ? 'trial_expired' : 'manual')}
          className="rounded-lg bg-teal-700 px-3 py-1.5 text-sm font-medium text-white hover:bg-teal-800"
        >
          Създай акаунт
        </button>
      </div>
    </div>
  );
}
