import { NextResponse } from 'next/server';
import Anthropic from '@anthropic-ai/sdk';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { getCurrentOrganization } from '@/lib/org.server';
import {
  MAX_FILE_BYTES,
  clampConfidence,
  detectMediaType,
  toDraftFields,
  type DraftMetadata,
  type ExtractDocumentResponse,
  type ExtractErrorCode,
} from '@/lib/ai-extract';
import {
  AiInvalidOutputError,
  AiNotConfiguredError,
  AiRefusedError,
  extractDocumentWithClaude,
} from '@/lib/claude.server';

export const runtime = 'nodejs';
export const maxDuration = 90;

const err = (status: number, code: ExtractErrorCode, message: string) =>
  NextResponse.json({ error: { code, message } }, { status });

type Credit = { source: 'guest' | 'plan' | 'ai_pack'; subscription_id: string | null; remaining: number };

// POST /api/ai/extract-document  (multipart/form-data: file, note?)
// 1) проверка на сесия, организация и права за запис
// 2) валидация на файла (PDF/JPEG/PNG/WebP, ≤ 5 MB, по съдържание)
// 3) изразходване на AI кредит (гост ≤ 3 / план / AI пакет) — атомарно в базата
// 4) Claude Sonnet разчита документа (structured output)
// 5) запис САМО като чернова (ai_draft) — потвърждава се ръчно от потребителя
export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return err(401, 'no_session', 'Няма активна сесия.');

  const org = await getCurrentOrganization(supabase, user.id);
  if (!org) return err(400, 'no_organization', 'Няма организация. Отвори таблото и опитай отново.');
  if (org.role === 'viewer') return err(403, 'read_only', 'Нямаш права да добавяш документи в тази организация.');

  // --- файл ---
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return err(400, 'invalid_file', 'Невалидна заявка.');
  }
  const file = form.get('file');
  const note = String(form.get('note') ?? '').trim().slice(0, 500) || null;
  if (!(file instanceof File) || file.size === 0) return err(400, 'invalid_file', 'Избери файл (PDF или снимка).');
  if (file.size > MAX_FILE_BYTES) return err(413, 'file_too_large', 'Файлът е по-голям от 5 MB.');

  const data = Buffer.from(await file.arrayBuffer());
  const mediaType = detectMediaType(data);
  if (!mediaType) return err(400, 'invalid_file', 'Поддържат се PDF, JPEG, PNG и WebP.');

  if (!process.env.ANTHROPIC_API_KEY) {
    return err(503, 'ai_not_configured', 'AI помощникът не е конфигуриран (липсва ANTHROPIC_API_KEY).');
  }

  // --- AI кредит ---
  const { data: creditData, error: creditError } = await supabase.rpc('consume_ai_credit', { p_org: org.id });
  if (creditError) {
    const m = creditError.message;
    if (m.includes('guest_ai_limit_reached')) return err(402, 'ai_limit_reached', 'Използва и трите безплатни AI анализа.');
    if (m.includes('trial_expired')) return err(402, 'trial_expired', 'Пробният период изтече.');
    if (m.includes('no_ai_credits')) {
      return err(402, 'no_ai_credits', 'Нямаш налични AI кредити. Активирай план или добави AI пакет.');
    }
    console.error('consume_ai_credit failed', creditError);
    return err(500, 'ai_unavailable', 'Не успяхме да проверим AI кредитите.');
  }
  const credit = creditData as Credit;

  const refund = async () => {
    const { error } = await createAdminClient().rpc('refund_ai_credit', {
      p_user_id: user.id,
      p_source: credit.source,
      p_subscription_id: credit.subscription_id,
    });
    if (error) console.error('refund_ai_credit failed', error);
  };

  // --- Claude ---
  let result: Awaited<ReturnType<typeof extractDocumentWithClaude>>;
  try {
    result = await extractDocumentWithClaude({ data, mediaType, org: { name: org.name, eik: org.eik }, note });
  } catch (e) {
    await refund();
    if (e instanceof AiNotConfiguredError) return err(503, 'ai_not_configured', 'AI помощникът не е конфигуриран.');
    if (e instanceof AiRefusedError) return err(422, 'ai_refused', 'AI не може да обработи този документ. Въведи го ръчно.');
    if (e instanceof AiInvalidOutputError) return err(502, 'ai_unavailable', 'AI не върна четим резултат. Опитай пак.');
    if (e instanceof Anthropic.RateLimitError) return err(503, 'ai_unavailable', 'AI услугата е натоварена. Опитай след минута.');
    if (e instanceof Anthropic.BadRequestError) {
      console.error('Claude bad request', e.message);
      return err(422, 'invalid_file', 'Документът не може да бъде прочетен (повреден или защитен файл?).');
    }
    if (e instanceof Anthropic.APIError) {
      console.error('Claude API error', e.status, e.message);
      return err(502, 'ai_unavailable', 'AI услугата временно не отговаря. Кредитът ти е върнат.');
    }
    console.error('extract-document failed', e);
    return err(502, 'ai_unavailable', 'AI услугата временно не отговаря. Кредитът ти е върнат.');
  }

  // --- чернова ---
  const fields = toDraftFields(result.extracted);
  const metadata: DraftMetadata = {
    model: result.model,
    document_kind: result.extracted.document_kind,
    direction: result.extracted.direction,
    suggested_category: result.extracted.suggested_category.slice(0, 200),
    suggested_account: result.extracted.suggested_account?.slice(0, 200) ?? null,
    vat_comment: result.extracted.vat_comment.slice(0, 1000),
    vat_amount: result.extracted.vat_amount,
    vat_rate_percent: result.extracted.vat_rate_percent,
    warnings: result.extracted.warnings.slice(0, 10).map((w) => w.slice(0, 300)),
    file: { name: file.name.slice(0, 200), media_type: mediaType, bytes: file.size },
    usage: result.usage,
    credit_source: credit.source,
  };

  const { data: draftId, error: draftError } = await supabase.rpc('create_ai_draft', {
    p_org: org.id,
    p_fields: fields,
    p_ai_metadata: metadata,
    p_confidence: clampConfidence(result.extracted.confidence),
    p_model: result.model,
  });
  if (draftError || !draftId) {
    console.error('create_ai_draft failed', draftError);
    return err(500, 'draft_failed', 'Документът е разчетен, но черновата не беше записана. Опитай пак.');
  }

  const body: ExtractDocumentResponse = {
    draftId: draftId as string,
    extracted: result.extracted,
    credits: { source: credit.source, remaining: credit.remaining },
  };
  return NextResponse.json(body);
}
