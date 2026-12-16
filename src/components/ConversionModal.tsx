'use client';

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import type { ConversionReason } from '@/lib/trial';
import { Turnstile } from '@/components/Turnstile';
import { useI18n } from '@/i18n/client';
import { fmt } from '@/i18n/format';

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
  const { t, locale } = useI18n();
  const router = useRouter();
  const [mode, setMode] = useState<Mode>('password');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [phase, setPhase] = useState<Phase>({ kind: 'form' });
  const [captchaToken, setCaptchaToken] = useState<string | null>(null);
  const emailRef = useRef<HTMLInputElement>(null);
  const copy = t.conversion.reasons[reason];

  useEffect(() => {
    emailRef.current?.focus();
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
        body: JSON.stringify({ mode, email, password: mode === 'password' ? password : undefined, captchaToken, locale }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        const code = data?.error?.code as keyof typeof t.conversion.errors | undefined;
        setPhase({ kind: 'error', message: (code && t.conversion.errors[code]) || t.common.genericError });
        return;
      }
      if (data?.status === 'signed_in') {
        onClose();
        router.replace('/app?welcome=1');
        router.refresh();
        return;
      }
      setPhase({ kind: 'email_sent', email });
    } catch {
      setPhase({ kind: 'error', message: t.common.networkError });
    }
  }

  const sending = phase.kind === 'sending';
  const input = 'mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 focus:border-teal-600 focus:outline-none';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="conversion-title"
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="max-h-[95vh] w-full max-w-md overflow-y-auto rounded-2xl bg-white p-6 shadow-xl">
        <div className="flex items-start justify-between gap-4">
          <h2 id="conversion-title" className="text-lg font-semibold text-slate-900">
            {copy.title}
          </h2>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-700" aria-label={t.common.close}>
            ✕
          </button>
        </div>
        <p className="mt-2 text-sm text-slate-600">{copy.text}</p>

        {phase.kind === 'email_sent' ? (
          <div className="mt-6 rounded-lg bg-teal-50 p-4 text-sm text-teal-900" role="status">
            <p className="font-medium">{t.conversion.emailSentTitle}</p>
            <p className="mt-1">{fmt(t.conversion.emailSentText, { email: phase.email })}</p>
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
                  {m === 'password' ? t.conversion.tabPassword : t.conversion.tabMagic}
                </button>
              ))}
            </div>

            <form onSubmit={submit} className="mt-4 space-y-3">
              <label className="block text-sm">
                <span className="text-slate-700">{t.conversion.email}</span>
                <input
                  ref={emailRef}
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className={input}
                />
              </label>
              {mode === 'password' ? (
                <label className="block text-sm">
                  <span className="text-slate-700">{t.conversion.password}</span>
                  <input
                    type="password"
                    required
                    minLength={8}
                    maxLength={72}
                    autoComplete="new-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className={input}
                  />
                </label>
              ) : (
                <p className="text-xs text-slate-500">{t.conversion.magicHint}</p>
              )}

              {phase.kind === 'error' ? (
                <p className="text-sm text-red-700" role="alert">
                  {phase.message}
                </p>
              ) : null}

              {mode === 'password' ? <Turnstile language={locale} onToken={setCaptchaToken} /> : null}

              <button
                type="submit"
                disabled={sending}
                className="w-full rounded-lg bg-teal-700 px-4 py-2.5 font-medium text-white hover:bg-teal-800 disabled:opacity-60"
              >
                {sending ? t.conversion.sending : mode === 'password' ? t.conversion.submitPassword : t.conversion.submitMagic}
              </button>
            </form>
          </>
        )}
      </div>
    </div>
  );
}
