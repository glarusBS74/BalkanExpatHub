import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { getTrialState } from '@/lib/trial.server';
import { jsonError } from '@/lib/http';

// POST /api/ai/analyze { text }
// Гост: изразходва 1 от 3-те безплатни анализа (атомарно в базата).
// 4-ти опит → 402 { code: 'ai_limit_reached' } → клиентът показва модала.
// ЗАБЕЛЕЖКА: самият AI модел се свързва в следващ етап; сега връща демо анализ.
export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return jsonError(401, 'no_session', 'Няма активна сесия.');

  const { text } = (await request.json().catch(() => ({}))) as { text?: string };
  const input = (text ?? '').trim();
  if (input.length < 3 || input.length > 5000) {
    return jsonError(400, 'invalid_text', 'Опиши документа или прихода (3–5000 символа).');
  }

  const trial = await getTrialState(supabase, user);
  let aiRemaining: number | null = null;

  if (trial.isGuest) {
    if (trial.status === 'trial_expired') {
      return jsonError(402, 'trial_expired', 'Пробният период изтече. Създай акаунт, за да продължиш.');
    }
    const { data, error } = await supabase.rpc('consume_guest_ai_credit');
    if (error) {
      return jsonError(402, 'ai_limit_reached', 'Използва и трите безплатни AI анализа. Създай акаунт за още.');
    }
    aiRemaining = data as number;
  }

  return NextResponse.json({ analysis: demoAnalysis(input), aiRemaining });
}

function demoAnalysis(text: string) {
  // Махаме датите (15.11.2026, 2026-11-15), после броим само числа с валута до тях.
  const withoutDates = text.replace(/\b\d{1,2}[./-]\d{1,2}(?:[./-]\d{2,4})?\b|\b\d{4}-\d{2}-\d{2}\b/g, ' ');
  const CURRENCY: Record<string, string> = { 'лв': 'BGN', 'лв.': 'BGN', bgn: 'BGN', eur: 'EUR', '€': 'EUR', 'евро': 'EUR' };
  const amounts = [
    ...withoutDates.matchAll(/(?<![\d№#])(\d{1,3}(?:[  ]\d{3})*(?:[.,]\d{1,2})?|\d+(?:[.,]\d{1,2})?)\s*(лв\.?|bgn|eur|€|евро)(?![\p{L}])/giu),
  ]
    .map((m) => ({
      value: Number(m[1].replace(/[  ]/g, '').replace(',', '.')),
      currency: CURRENCY[m[2].toLowerCase()] ?? m[2],
    }))
    .filter((a) => Number.isFinite(a.value) && a.value > 0)
    .slice(0, 3);

  return {
    summary: 'Демо анализ: AI моделът ще бъде свързан в следващ етап.',
    detectedAmounts: amounts,
    suggestion:
      amounts.length > 0
        ? 'Добави сумата като приход, ако е облагаема доставка — тя се брои към ДДС прага.'
        : 'Не открих сума. Добави ръчно записа по-долу.',
  };
}
