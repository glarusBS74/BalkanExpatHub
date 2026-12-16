'use client';

import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useConversion } from '@/components/ConversionModal';
import type { ExtractDocumentResponse } from '@/lib/ai-extract';
import type { TrialState } from '@/lib/trial';
import { useI18n } from '@/i18n/client';
import { fmt } from '@/i18n/format';

const ACCEPT = 'application/pdf,image/jpeg,image/png,image/webp';
const MAX_BYTES = 5 * 1024 * 1024;

export function AiDocumentUpload({ trial, readOnly }: { trial: TrialState; readOnly: boolean }) {
  const { t, locale } = useI18n();
  const router = useRouter();
  const { open } = useConversion();
  const fileRef = useRef<HTMLInputElement>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    // Клиентска проверка (сървърът и базата проверяват отново).
    if (trial.isGuest && trial.status !== 'active_trial') {
      open(trial.status === 'trial_expired' ? 'trial_expired' : 'ai_limit_reached');
      return;
    }
    const file = fileRef.current?.files?.[0];
    if (!file) return setError(t.ai.chooseFile);
    if (file.size > MAX_BYTES) return setError(t.ai.errors.file_too_large);

    const body = new FormData();
    body.set('file', file);
    body.set('locale', locale);
    if (note.trim()) body.set('note', note.trim());

    setBusy(true);
    try {
      const res = await fetch('/api/ai/extract-document', { method: 'POST', body });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        const code = data?.error?.code as string | undefined;
        if (code === 'ai_limit_reached' || code === 'trial_expired') open(code);
        else setError((code && t.ai.errors[code]) || t.common.genericError);
        return;
      }
      const { draftId } = data as ExtractDocumentResponse;
      router.push(`/app/ai?draft=${draftId}`);
      router.refresh();
    } catch {
      setError(t.common.networkError);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-4">
      <h2 className="text-sm font-semibold text-slate-900">{t.ai.uploadTitle}</h2>
      <p className="mt-1 text-xs text-slate-500">
        {t.ai.uploadHint}{' '}
        {trial.isGuest ? fmt(t.ai.guestCredits, { left: trial.aiRemaining, total: trial.aiLimit }) : t.ai.memberCredits}
      </p>
      <form onSubmit={submit} className="mt-3 space-y-2">
        <input
          ref={fileRef}
          type="file"
          name="file"
          accept={ACCEPT}
          disabled={busy || readOnly}
          className="block w-full text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-slate-100 file:px-3 file:py-1.5 file:text-sm hover:file:bg-slate-200"
        />
        <input
          value={note}
          onChange={(e) => setNote(e.target.value)}
          maxLength={500}
          placeholder={t.ai.notePlaceholder}
          disabled={busy || readOnly}
          className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
        />
        <button
          type="submit"
          disabled={busy || readOnly}
          className="inline-flex items-center gap-2 rounded-lg bg-violet-700 px-4 py-2 text-sm font-medium text-white hover:bg-violet-800 disabled:opacity-50"
        >
          {busy ? <span className="h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent" aria-hidden="true" /> : null}
          {busy ? t.ai.busy : t.ai.submit}
        </button>
      </form>
      {error ? (
        <p className="mt-2 text-sm text-red-700" role="alert">
          {error}
        </p>
      ) : null}
      {readOnly ? <p className="mt-2 text-xs text-slate-500">{t.common.readOnly}</p> : null}
    </section>
  );
}
