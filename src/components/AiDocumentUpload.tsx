'use client';

import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { FileUp, Sparkles, X } from 'lucide-react';
import { useConversion } from '@/components/ConversionModal';
import { Button, Card, CardTitle, Notice, Spinner, cx, fieldClass } from '@/components/ui';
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
  const [file, setFile] = useState<File | null>(null);
  const [dragging, setDragging] = useState(false);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const disabled = busy || readOnly;

  function pick(f: File | null | undefined) {
    setError(null);
    if (!f) return;
    if (f.size > MAX_BYTES) {
      setError(t.ai.errors.file_too_large);
      return;
    }
    setFile(f);
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    // Клиентска проверка (сървърът и базата проверяват отново).
    if (trial.isGuest && trial.status !== 'active_trial') {
      open(trial.status === 'trial_expired' ? 'trial_expired' : 'ai_limit_reached');
      return;
    }
    if (!file) return setError(t.ai.chooseFile);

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
      setFile(null);
      setNote('');
      router.push(`/app/ai?draft=${draftId}`);
      router.refresh();
    } catch {
      setError(t.common.networkError);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <CardTitle>{t.ai.uploadTitle}</CardTitle>
      <p className="mt-1 text-sm text-muted">
        {t.ai.uploadHint}{' '}
        {trial.isGuest ? fmt(t.ai.guestCredits, { left: trial.aiRemaining, total: trial.aiLimit }) : t.ai.memberCredits}
      </p>

      <form onSubmit={submit} className="mt-5 space-y-4">
        <label
          onDragOver={(e) => {
            e.preventDefault();
            if (!disabled) setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            if (!disabled) pick(e.dataTransfer.files?.[0]);
          }}
          className={cx(
            'group flex min-h-40 cursor-pointer flex-col items-center justify-center gap-3 rounded-soft border-2 border-dashed px-6 py-8 text-center',
            'transition-all duration-300 ease-out-soft',
            dragging ? 'scale-[1.01] border-olive bg-sage-soft/70' : 'border-sage/70 bg-white/40 hover:border-olive hover:bg-white/70',
            disabled && 'pointer-events-none opacity-60',
          )}
        >
          <span
            className={cx(
              'grid h-14 w-14 place-items-center rounded-2xl bg-sage-soft text-olive transition-transform duration-500 ease-spring',
              dragging ? '-translate-y-1 scale-110' : 'group-hover:-translate-y-1',
            )}
          >
            <FileUp aria-hidden="true" className="h-7 w-7" strokeWidth={1.8} />
          </span>
          {file ? (
            <span className="inline-flex max-w-full animate-pop items-center gap-2 rounded-full bg-paper px-4 py-1.5 text-sm font-semibold text-forest shadow-soft">
              <span className="truncate">{file.name}</span>
              <button
                type="button"
                onClick={(e) => {
                  e.preventDefault();
                  setFile(null);
                  if (fileRef.current) fileRef.current.value = '';
                }}
                className="grid h-6 w-6 cursor-pointer place-items-center rounded-full text-muted hover:bg-sage-soft hover:text-forest"
                aria-label={t.common.clear}
              >
                <X aria-hidden="true" className="h-3.5 w-3.5" />
              </button>
            </span>
          ) : (
            <span className="text-sm font-semibold text-forest">{t.ai.chooseFile}</span>
          )}
          <span className="text-xs text-muted">PDF · JPG · PNG · WebP</span>
          <input
            ref={fileRef}
            type="file"
            name="file"
            accept={ACCEPT}
            disabled={disabled}
            onChange={(e) => pick(e.target.files?.[0])}
            className="sr-only"
          />
        </label>

        <input
          value={note}
          onChange={(e) => setNote(e.target.value)}
          maxLength={500}
          placeholder={t.ai.notePlaceholder}
          disabled={disabled}
          className={fieldClass}
          aria-label={t.ai.notePlaceholder}
        />

        <Button type="submit" size="lg" disabled={disabled || !file}>
          {busy ? <Spinner /> : <Sparkles aria-hidden="true" className="h-5 w-5" />}
          {busy ? t.ai.busy : t.ai.submit}
        </Button>
      </form>

      {error ? (
        <Notice tone="danger" role="alert" className="mt-4">
          {error}
        </Notice>
      ) : null}
      {readOnly ? <p className="mt-3 text-sm text-muted">{t.common.readOnly}</p> : null}
    </Card>
  );
}
