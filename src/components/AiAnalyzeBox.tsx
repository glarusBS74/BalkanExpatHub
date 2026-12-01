'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useConversion } from '@/components/ConversionModal';
import type { TrialState } from '@/lib/trial';

interface Analysis {
  summary: string;
  detectedAmounts: { value: number; currency: string }[];
  suggestion: string;
}

export function AiAnalyzeBox({ trial }: { trial: TrialState }) {
  const router = useRouter();
  const { open } = useConversion();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Analysis | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function analyze(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    // Клиентска проверка — спестява заявка; сървърът проверява отново.
    if (trial.isGuest && trial.status !== 'active_trial') {
      open(trial.status === 'trial_expired' ? 'trial_expired' : 'ai_limit_reached');
      return;
    }

    setBusy(true);
    try {
      const res = await fetch('/api/ai/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text }),
      });
      const data = await res.json();
      if (!res.ok) {
        const code = data?.error?.code;
        if (code === 'ai_limit_reached' || code === 'trial_expired') open(code);
        else setError(data?.error?.message ?? 'Анализът не успя.');
        return;
      }
      setResult(data.analysis);
      router.refresh(); // обновява банера (оставащи анализи)
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-4">
      <h2 className="text-sm font-semibold text-slate-900">AI помощник</h2>
      <form onSubmit={analyze} className="mt-3 space-y-2">
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={3}
          placeholder="Напр.: Фактура 0000123 към Acme Ltd за уеб услуги, 2 500 EUR, 15.11.2026"
          className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
        />
        <button
          type="submit"
          disabled={busy || text.trim().length < 3}
          className="rounded-lg bg-slate-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-slate-700 disabled:opacity-50"
        >
          {busy ? 'Анализиране…' : 'Анализирай'}
        </button>
      </form>
      {error ? <p className="mt-2 text-sm text-red-700">{error}</p> : null}
      {result ? (
        <div className="mt-3 rounded-lg bg-slate-50 p-3 text-sm text-slate-700" data-testid="ai-result">
          <p className="font-medium">{result.summary}</p>
          {result.detectedAmounts.length > 0 ? (
            <p className="mt-1">
              Открити суми: {result.detectedAmounts.map((a) => `${a.value} ${a.currency}`.trim()).join(', ')}
            </p>
          ) : null}
          <p className="mt-1">{result.suggestion}</p>
        </div>
      ) : null}
    </section>
  );
}
