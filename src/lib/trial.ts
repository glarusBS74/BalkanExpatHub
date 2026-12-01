// Логика за пробния период (Try-Before-Signup). Чиста функция — ползва се
// и на сървъра, и в браузъра, и в unit тестовете (node --test).
// Твърдите лимити са в базата (consume_guest_ai_credit, entries_guest_limits, RLS).

export const TRIAL_DAYS = 14;
export const TRIAL_WARNING_DAYS = 3;
const DAY_MS = 24 * 60 * 60 * 1000;

export type TrialStatus = 'active_trial' | 'ai_limit_reached' | 'trial_expired' | 'member';

export interface TrialProfile {
  is_guest: boolean;
  trial_expires_at: string | null;
  ai_guest_used_count: number;
  ai_guest_limit: number;
  guest_manual_entry_limit: number;
}

export interface TrialState {
  status: TrialStatus;
  isGuest: boolean;
  expiresAt: string | null;
  daysLeft: number;
  aiUsed: number;
  aiLimit: number;
  aiRemaining: number;
  manualUsed: number;
  manualLimit: number;
  manualRemaining: number;
  /** Гост с оставащи ≤ TRIAL_WARNING_DAYS дни (преди изтичане на 14-ия ден). */
  showExpiryWarning: boolean;
}

// Действия, които отварят модала за регистрация.
export type ConversionReason =
  | 'ai_limit_reached'
  | 'trial_expired'
  | 'entry_limit_reached'
  | 'export_report'
  | 'vat_alerts'
  | 'invite_accountant'
  | 'manual';

export function computeTrialState(
  profile: TrialProfile,
  manualUsed: number,
  now: Date = new Date(),
): TrialState {
  const aiLimit = profile.ai_guest_limit;
  const aiUsed = Math.min(profile.ai_guest_used_count, aiLimit);
  const manualLimit = profile.guest_manual_entry_limit;

  if (!profile.is_guest) {
    return {
      status: 'member',
      isGuest: false,
      expiresAt: null,
      daysLeft: 0,
      aiUsed: 0,
      aiLimit: 0,
      aiRemaining: 0,
      manualUsed,
      manualLimit: 0,
      manualRemaining: 0,
      showExpiryWarning: false,
    };
  }

  const expiresMs = profile.trial_expires_at ? Date.parse(profile.trial_expires_at) : Number.POSITIVE_INFINITY;
  const msLeft = expiresMs - now.getTime();
  const expired = msLeft <= 0;
  const daysLeft = expired ? 0 : Number.isFinite(msLeft) ? Math.ceil(msLeft / DAY_MS) : TRIAL_DAYS;
  const aiRemaining = Math.max(0, aiLimit - aiUsed);

  // Което настъпи първо: изтекли 14 дни → trial_expired; изчерпани AI анализи → ai_limit_reached.
  const status: TrialStatus = expired ? 'trial_expired' : aiRemaining === 0 ? 'ai_limit_reached' : 'active_trial';

  return {
    status,
    isGuest: true,
    expiresAt: profile.trial_expires_at,
    daysLeft,
    aiUsed,
    aiLimit,
    aiRemaining,
    manualUsed,
    manualLimit,
    manualRemaining: Math.max(0, manualLimit - manualUsed),
    showExpiryWarning: !expired && daysLeft <= TRIAL_WARNING_DAYS,
  };
}

export function pluralDays(n: number): string {
  return n === 1 ? '1 ден' : `${n} дни`;
}
