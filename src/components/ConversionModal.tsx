'use client';

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import type { ConversionReason } from '@/lib/trial';
import { Turnstile } from '@/components/Turnstile';

const REASON_COPY: Record<ConversionReason, { title: string; text: string }> = {
  ai_limit_reached: {
    title: 'Използва трите безплатни AI анализа',
    text: 'Създай безплатен акаунт, за да продължиш с AI помощника. Всичко въведено досега остава.',
  },
  trial_expired: {
    title: '14-дневният пробен период изтече',
    text: 'Данните ти са запазени, но вече са само за четене. Създай акаунт, за да продължиш да работиш с тях.',
  },
  entry_limit_reached: {
    title: 'Достигна 10 записа в пробния режим',
    text: 'Създай акаунт, за да добавяш неограничено приходи и документи.',
  },
  export_report: {
    title: 'Експортът на отчети е за регистрирани потребители',
    text: 'Създай акаунт, за да изтеглиш отчета. Данните от пробния период ще бъдат запазени.',
  },
  vat_alerts: {
    title: 'ДДС имейл алармите изискват акаунт',
    text: 'Нужен ни е потвърден имейл, за да те известим преди да доближиш прага от 51 130 € (100 000 лв.).',
  },
  invite_accountant: {
    title: 'Покани счетоводител',
    text: 'За да споделиш данните си със счетоводител, първо създай акаунт.',
  },
  manual: {
    title: 'Създай безплатен акаунт',
    text: 'Запази всичко, което си въвел(а) в пробния период, и продължи без ограничения.',
  },
};

interface ConversionContextValue {
  open: (reason: ConversionReason) => void;
}

const ConversionContext = createContext<ConversionContextValue | null>(null);

export function useConversion(): ConversionContextValue {
  const ctx = useContext(ConversionContext);
  if (!ctx) throw new Error('useConversion must be used inside <ConversionProvider>');
  return ctx;
}

export function ConversionProvider({
  children,
  initialReason = null,
}: {
  children: ReactNode;
  initialReason?: ConversionReason | null;
}) {
  const [reason, setReason] = useState<ConversionReason | null>(initialReason);
  const open = useCallback((r: ConversionReason) => setReason(r), []);

  return (
    <ConversionContext.Provider value={{ open }}>
      {children}
      {reason ? <ConversionModal reason={reason} onClose={() => setReason(null)} /> : null}
    </ConversionContext.Provider>
  );
}

type Mode = 'password' | 'magic';
type Phase = { kind: 'form' } | { kind: 'sending' } | { kind: 'email_sent'; email: string } | { kind: 'error'; message: string };

function ConversionModal({ reason, onClose }: { reason: ConversionReason; onClose: () => void }) {
  const router = useRouter();
  const [mode, setMode] = useState<Mode>('password');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [phase, setPhase] = useState<Phase>({ kind: 'form' });
  const [captchaToken, setCaptchaToken] = useState<string | null>(null);
  const copy = REASON_COPY[reason];

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setPhase({ kind: 'sending' });
    try {
      const res = await fetch('/api/auth/signup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode, email, password: mode === 'password' ? password : undefined, captchaToken }),
      });
      const data = await res.json();
      if (!res.ok) {
        setPhase({ kind: 'error', message: data?.error?.message ?? 'Нещо се обърка. Опитай отново.' });
        return;
      }
      if (data.status === 'signed_in') {
        onClose();
        router.replace('/app?welcome=1');
        router.refresh();
        return;
      }
      setPhase({ kind: 'email_sent', email });
    } catch {
      setPhase({ kind: 'error', message: 'Няма връзка със сървъра. Опитай отново.' });
    }
  }

  const sending = phase.kind === 'sending';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="conversion-title"
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
        <div className="flex items-start justify-between gap-4">
          <h2 id="conversion-title" className="text-lg font-semibold text-slate-900">
            {copy.title}
          </h2>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-700" aria-label="Затвори">
            ✕
          </button>
        </div>
        <p className="mt-2 text-sm text-slate-600">{copy.text}</p>

        {phase.kind === 'email_sent' ? (
          <div className="mt-6 rounded-lg bg-teal-50 p-4 text-sm text-teal-900">
            <p className="font-medium">Провери пощата си</p>
            <p className="mt-1">
              Изпратихме линк до <strong>{phase.email}</strong>. Отвори го, за да завършиш регистрацията — данните от
              пробния период ще бъдат прехвърлени автоматично.
            </p>
          </div>
        ) : (
          <>
            <div className="mt-5 grid grid-cols-2 rounded-lg bg-slate-100 p-1 text-sm" role="tablist">
              {(['password', 'magic'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  role="tab"
                  aria-selected={mode === m}
                  onClick={() => setMode(m)}
                  className={`rounded-md px-3 py-1.5 ${mode === m ? 'bg-white font-medium shadow-sm' : 'text-slate-600'}`}
                >
                  {m === 'password' ? 'Имейл и парола' : 'Magic Link'}
                </button>
              ))}
            </div>

            <form onSubmit={submit} className="mt-4 space-y-3">
              <label className="block text-sm">
                <span className="text-slate-700">Имейл</span>
                <input
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 focus:border-teal-600 focus:outline-none"
                />
              </label>
              {mode === 'password' ? (
                <label className="block text-sm">
                  <span className="text-slate-700">Парола (мин. 8 символа)</span>
                  <input
                    type="password"
                    required
                    minLength={8}
                    maxLength={72}
                    autoComplete="new-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 focus:border-teal-600 focus:outline-none"
                  />
                </label>
              ) : (
                <p className="text-xs text-slate-500">
                  Ще получиш еднократен линк за вход. Работи и ако вече имаш акаунт.
                </p>
              )}

              {phase.kind === 'error' ? <p className="text-sm text-red-700">{phase.message}</p> : null}

              {mode === 'password' ? <Turnstile onToken={setCaptchaToken} /> : null}

              <button
                type="submit"
                disabled={sending}
                className="w-full rounded-lg bg-teal-700 px-4 py-2.5 font-medium text-white hover:bg-teal-800 disabled:opacity-60"
              >
                {sending ? 'Изпращане…' : mode === 'password' ? 'Създай акаунт' : 'Изпрати Magic Link'}
              </button>
            </form>
          </>
        )}
      </div>
    </div>
  );
}
