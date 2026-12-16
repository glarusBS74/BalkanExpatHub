'use client';

import { useState } from 'react';
import { Bell, Download, Lock, UserPlus, type LucideIcon } from 'lucide-react';
import { useConversion } from '@/components/ConversionModal';
import { Card, CardTitle, cx } from '@/components/ui';
import type { ConversionReason } from '@/lib/trial';
import { useI18n } from '@/i18n/client';

// Действия, които за гост отварят модала за регистрация.
export function GatedActions({ isGuest }: { isGuest: boolean }) {
  const { t } = useI18n();
  const { open } = useConversion();
  const [notice, setNotice] = useState<string | null>(null);

  const gated = (reason: ConversionReason, memberAction: () => void) => () => {
    if (isGuest) open(reason);
    else memberAction();
  };
  const soon = () => setNotice(t.gated.comingSoon);

  const actions: Array<{ icon: LucideIcon; label: string; onClick: () => void }> = [
    { icon: Download, label: t.gated.export, onClick: gated('export_report', () => (window.location.href = '/api/export')) },
    { icon: Bell, label: t.gated.vatAlerts, onClick: gated('vat_alerts', soon) },
    { icon: UserPlus, label: t.gated.inviteAccountant, onClick: gated('invite_accountant', soon) },
  ];

  return (
    <Card>
      <CardTitle>{t.gated.title}</CardTitle>
      <div className="mt-4 grid gap-2">
        {actions.map(({ icon: Icon, label, onClick }) => (
          <button
            key={label}
            onClick={onClick}
            className={cx(
              'group flex h-14 w-full cursor-pointer items-center gap-3 rounded-2xl border border-line bg-white/60 px-4 text-left font-semibold text-forest',
              'transition-all duration-300 ease-out-soft hover:-translate-y-0.5 hover:border-sage hover:bg-white hover:shadow-soft active:scale-[0.98]',
            )}
          >
            <span className="grid h-9 w-9 place-items-center rounded-xl bg-sage-soft text-olive transition-transform duration-300 ease-spring group-hover:scale-110 group-hover:-rotate-6">
              <Icon aria-hidden="true" className="h-[18px] w-[18px]" strokeWidth={1.9} />
            </span>
            <span className="flex-1">{label}</span>
            {isGuest ? <Lock aria-hidden="true" className="h-4 w-4 text-muted" /> : null}
          </button>
        ))}
      </div>
      {isGuest ? (
        <p className="mt-3 flex items-center gap-1.5 text-xs text-muted">
          <Lock aria-hidden="true" className="h-3.5 w-3.5" /> {t.gated.requiresAccount}
        </p>
      ) : null}
      {notice ? <p className="mt-3 animate-pop text-sm text-muted">{notice}</p> : null}
    </Card>
  );
}
