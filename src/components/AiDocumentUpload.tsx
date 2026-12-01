'use client';

import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useConversion } from '@/components/ConversionModal';
import type { ExtractDocumentResponse } from '@/lib/ai-extract';
import type { TrialState } from '@/lib/trial';

const ACCEPT = 'application/pdf,image/jpeg,image/png,image/webp';
const MAX_BYTES = 5 * 1024 * 1024;

export function AiDocumentUpload({ trial, readOnly }: { trial: TrialState; readOnly: boolean }) {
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
    if (!file) return setError('Избери файл.');
    if (file.size > MAX_BYTES) return setError('Файлът е по-голям от 5 MB.');

    const body = new FormData();
    body.set('file', file);
    if (note.trim()) body.set('note', note.trim());

    setBusy(true);
    try {
      const res = await fetch('/api/ai/extract-document', { method: 'POST', body });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        const code = data?.error?.code as string | undefined;
        if (code === 'ai_limit_reached' || code === 'trial_expired') open(code);
        else setError(data?.error?.message ?? 'Разчитането не успя. Опитай пак.');
        return;
      }
      const { draftId } = data as ExtractDocumentResponse;
      router.push(`/app/ai?draft=${draftId}`);
      router.refresh();
    } catch {
      setError('Няма връзка със сървъра.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-4">
      <h2 className="text-sm font-semibold text-slate-900">Качи фактура, бележка или документ</h2>
      <p className="mt-1 text-xs text-slate-500">
        PDF, JPEG, PNG или WebP до 5 MB.{' '}
        {trial.isGuest ? `Безплатни AI анализи: ${trial.aiRemaining} от ${trial.aiLimit}.` : 'Изразходва 1 AI кредит от плана или пакета.'}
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
          placeholder="Бележка за AI (по желание), напр. „това е мой разход за офис“"
          disabled={busy || readOnly}
          className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
        />
        <button
          type="submit"
          disabled={busy || readOnly}
          className="rounded-lg bg-violet-700 px-4 py-2 text-sm font-medium text-white hover:bg-violet-800 disabled:opacity-50"
        >
          {busy ? 'AI разчита документа…' : 'Разчети с AI'}
        </button>
      </form>
      {error ? <p className="mt-2 text-sm text-red-700">{error}</p> : null}
      {readOnly ? <p className="mt-2 text-xs text-slate-500">Само за четене.</p> : null}
    </section>
  );
}
