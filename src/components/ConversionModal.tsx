'use client';

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import type { ConversionReason } from '@/lib/trial';
import { Turnstile } from '@/components/Turnstile';
import { useI18n } from '@/i18n/client';
import { fmt } from '@/i18n/format';
import { KeyRound, Leaf, MailCheck, Wand2, X } from 'lucide-react';
import { Button, Spinner, cx, fieldClass, labelClass } from '@/components/ui';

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

  return (
    <div
      className="fixed inset-0 z-50 flex animate-fade items-end justify-center bg-forest/35 p-0 backdrop-blur-sm sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="conversion-title"
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="max-h-[94vh] w-full max-w-md animate-pop overflow-y-auto rounded-t-[1.75rem] border border-line bg-paper p-6 shadow-lift sm:rounded-[1.75rem] sm:p-7">
        <div className="flex items-start justify-between gap-4">
          <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-sage-soft text-olive">
            <Leaf aria-hidden="true" className="h-6 w-6 animate-sway" strokeWidth={1.8} />
          </span>
          <button
            onClick={onClose}
            className="grid h-11 w-11 cursor-pointer place-items-center rounded-2xl text-muted transition-all duration-300 hover:rotate-90 hover:bg-sage-soft hover:text-forest"
            aria-label={t.common.close}
          >
            <X aria-hidden="true" className="h-5 w-5" />
          </button>
        </div>
        <h2 id="conversion-title" className="mt-4 font-display text-xl font-semibold text-forest">
          {copy.title}
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-muted">{copy.text}</p>

        {phase.kind === 'email_sent' ? (
          <div className="mt-6 animate-pop rounded-2xl border border-sage/60 bg-sage-soft/70 p-5 text-sm text-forest" role="status">
            <MailCheck aria-hidden="true" className="h-7 w-7 text-olive" strokeWidth={1.8} />
            <p className="mt-2 font-display text-base font-semibold">{t.conversion.emailSentTitle}</p>
            <p className="mt-1 leading-relaxed">{fmt(t.conversion.emailSentText, { email: phase.email })}</p>
          </div>
        ) : (
          <>
            <div className="relative mt-6 grid grid-cols-2 rounded-2xl bg-cream p-1 text-sm" role="tablist">
              <span
                aria-hidden="true"
                className={cx(
                  'absolute inset-y-1 left-1 w-[calc(50%-0.25rem)] rounded-xl bg-paper shadow-soft transition-transform duration-300 ease-out-soft',
                  mode === 'magic' && 'translate-x-full',
                )}
              />
              {(['password', 'magic'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  role="tab"
                  aria-selected={mode === m}
                  onClick={() => setMode(m)}
                  className={cx(
                    'relative z-10 flex h-11 cursor-pointer items-center justify-center gap-2 rounded-xl font-semibold transition-colors duration-300',
                    mode === m ? 'text-forest' : 'text-muted hover:text-forest',
                  )}
                >
                  {m === 'password' ? <KeyRound aria-hidden="true" className="h-4 w-4" /> : <Wand2 aria-hidden="true" className="h-4 w-4" />}
                  {m === 'password' ? t.conversion.tabPassword : t.conversion.tabMagic}
                </button>
              ))}
            </div>

            <form onSubmit={submit} className="mt-5 space-y-4">
              <label className={labelClass}>
                {t.conversion.email}
                <input
                  ref={emailRef}
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className={fieldClass}
                />
              </label>
              {mode === 'password' ? (
                <label className={labelClass}>
                  {t.conversion.password}
                  <input
                    type="password"
                    required
                    minLength={8}
                    maxLength={72}
                    autoComplete="new-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className={fieldClass}
                  />
                </label>
              ) : (
                <p className="rounded-xl bg-cream px-4 py-3 text-sm text-muted">{t.conversion.magicHint}</p>
              )}

              {phase.kind === 'error' ? (
                <p className="animate-pop rounded-xl bg-brick-soft px-4 py-2.5 text-sm text-brick" role="alert">
                  {phase.message}
                </p>
              ) : null}

              {mode === 'password' ? <Turnstile language={locale} onToken={setCaptchaToken} /> : null}

              <Button type="submit" size="lg" block disabled={sending}>
                {sending ? <Spinner /> : null}
                {sending ? t.conversion.sending : mode === 'password' ? t.conversion.submitPassword : t.conversion.submitMagic}
              </Button>
            </form>
          </>
        )}
      </div>
    </div>
  );
}
