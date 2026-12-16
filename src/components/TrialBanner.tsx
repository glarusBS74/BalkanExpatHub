'use client';

import { AlertTriangle, CalendarClock, FileText, PencilLine, Sparkles } from 'lucide-react';
import type { TrialState } from '@/lib/trial';
import { useConversion } from '@/components/ConversionModal';
import { Button, cx } from '@/components/ui';
import { useI18n } from '@/i18n/client';
import { fmt, plural } from '@/i18n/format';

// Банер: оставащи дни, AI анализи и ръчни записи (с малки индикатори) +
// предупреждение преди изтичане.
export function TrialBanner({ trial }: { trial: TrialState }) {
  const { t, locale } = useI18n();
  const { open } = useConversion();
  if (!trial.isGuest) return null;

  const expired = trial.status === 'trial_expired';
  const days = plural(locale, trial.daysLeft, t.trial.days);
  const tone = expired
    ? 'border-brick/25 bg-brick-soft/70'
    : trial.showExpiryWarning
      ? 'border-ochre/25 bg-ochre-soft/80'
      : 'border-line bg-paper/90';

  const meters = [
    { icon: CalendarClock, label: fmt(t.trial.daysLeft, { days }), value: trial.daysLeft, max: 14, id: 'trial-days-left' },
    { icon: Sparkles, label: fmt(t.trial.aiLeft, { left: trial.aiRemaining, total: trial.aiLimit }), value: trial.aiRemaining, max: trial.aiLimit, id: 'trial-ai-left' },
    { icon: PencilLine, label: fmt(t.trial.entriesLeft, { left: trial.manualRemaining, total: trial.manualLimit }), value: trial.manualRemaining, max: trial.manualLimit, id: 'trial-entries-left' },
  ];

  return (
    <div className={cx('rounded-soft border px-5 py-4 shadow-soft', tone)} role="status" data-testid="trial-banner">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0 sm:flex-1">
          {expired ? (
            <p className="flex items-center gap-2 font-semibold text-brick">
              <AlertTriangle aria-hidden="true" className="h-5 w-5" /> {t.trial.expired}
            </p>
          ) : (
            <>
              <p className="text-sm font-semibold text-forest">{t.trial.bannerLabel}</p>
              <ul className="mt-2 grid gap-x-6 gap-y-3 sm:flex sm:flex-wrap">
                {meters.map(({ icon: Icon, label, value, max, id }) => (
                  <li key={id} className="sm:min-w-[9rem]">
                    <span className="flex items-center gap-1.5 text-sm text-ink" data-testid={id}>
                      <Icon aria-hidden="true" className="h-4 w-4 text-olive" strokeWidth={1.9} />
                      {label}
                    </span>
                    <span className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-sage-soft" aria-hidden="true">
                      <span
                        className="block h-full origin-left animate-grow rounded-full bg-olive"
                        style={{ width: `${Math.max(0, Math.min(100, (value / Math.max(1, max)) * 100))}%` }}
                      />
                    </span>
                  </li>
                ))}
              </ul>
            </>
          )}
          {trial.showExpiryWarning ? (
            <p className="mt-3 flex items-center gap-2 text-sm font-semibold text-ochre" data-testid="trial-warning">
              <AlertTriangle aria-hidden="true" className="h-4 w-4" />
              {trial.daysLeft <= 1 ? t.trial.expiresToday : fmt(t.trial.expiresIn, { days })}
            </p>
          ) : null}
          {trial.showExpiryWarning || expired ? <p className="mt-1 text-sm text-muted">{t.trial.purgeNotice}</p> : null}
          {trial.status === 'ai_limit_reached' ? (
            <p className="mt-2 flex items-center gap-2 text-sm text-muted">
              <FileText aria-hidden="true" className="h-4 w-4" /> {t.trial.aiExhausted}
            </p>
          ) : null}
        </div>
        <Button size="lg" className="w-full sm:w-auto" onClick={() => open(expired ? 'trial_expired' : 'manual')}>
          {t.common.createAccount}
        </Button>
      </div>
    </div>
  );
}
