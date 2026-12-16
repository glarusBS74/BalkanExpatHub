import { randomUUID } from 'node:crypto';
import { NextResponse } from 'next/server';
import Anthropic from '@anthropic-ai/sdk';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { getCurrentOrganization } from '@/lib/org.server';
import { AI_DAILY_LIMIT, checkRateLimits, clientIp, hashIp } from '@/lib/rate-limit.server';
import { inspectPdf } from '@/lib/pdf.server';
import { isLocale } from '@/i18n/config';
import { getLocale } from '@/i18n/server';
import {
  MAX_FILE_BYTES,
  MAX_PDF_PAGES,
  choosePdfInput,
  clampConfidence,
  detectMediaType,
  extensionFor,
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
  type DocumentInput,
} from '@/lib/claude.server';

export const runtime = 'nodejs';
export const maxDuration = 90;

const DOCUMENTS_BUCKET = 'documents';

const err = (status: number, code: ExtractErrorCode, message: string) =>
  NextResponse.json({ error: { code, message } }, { status });

type Credit = { source: 'guest' | 'plan' | 'ai_pack'; subscription_id: string | null; remaining: number };

// POST /api/ai/extract-document  (multipart/form-data: file, note?)
// 1) сесия, организация, права за запис
// 2) лимити: IP, потребител, глобален дневен AI бюджет
// 3) файл: PDF/JPEG/PNG/WebP ≤ 5 MB (по съдържание), PDF ≤ 10 страници
// 4) AI кредит (гост ≤ 3 / план / AI пакет) — атомарно в базата
// 5) Claude Sonnet: PDF с текстов слой → само текст (евтино), иначе PDF/снимка
// 6) оригиналът се пази в private bucket; записът е САМО чернова (ai_draft)
export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return err(401, 'no_session', 'No active session.');

  const org = await getCurrentOrganization();
  if (!org) return err(400, 'no_organization', 'No organization.');
  if (org.role === 'viewer') return err(403, 'read_only', 'Read-only access.');

  if (!process.env.ANTHROPIC_API_KEY) return err(503, 'ai_not_configured', 'AI is not configured.');

  // --- лимити (преди да четем файла и да харчим кредит) ---
  const ip = hashIp(clientIp(request.headers));
  const day = new Date().toISOString().slice(0, 10);
  const blocked = await checkRateLimits([
    { key: `ai:user:${user.id}`, limit: 10, windowSeconds: 600 },
    { key: `ai:ip:${ip}`, limit: 30, windowSeconds: 3600 },
    { key: `ai:global:${day}`, limit: AI_DAILY_LIMIT, windowSeconds: 86_400 },
  ]);
  if (blocked) {
    if (blocked.error) return err(503, 'ai_unavailable', 'Rate limiting is unavailable.');
    if (blocked.key.startsWith('ai:global')) console.warn('AI daily budget reached', { limit: AI_DAILY_LIMIT });
    return err(429, 'rate_limited', 'Too many requests. Try again later.');
  }

  // --- файл ---
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return err(400, 'invalid_file', 'Invalid request.');
  }
  const file = form.get('file');
  const note = String(form.get('note') ?? '').trim().slice(0, 500) || null;
  const formLocale = form.get('locale');
  const locale = isLocale(formLocale) ? formLocale : await getLocale();
  if (!(file instanceof File) || file.size === 0) return err(400, 'invalid_file', 'Choose a file.');
  if (file.size > MAX_FILE_BYTES) return err(413, 'file_too_large', 'File is larger than 5 MB.');

  const data = Buffer.from(await file.arrayBuffer());
  const mediaType = detectMediaType(data);
  if (!mediaType) return err(400, 'invalid_file', 'Unsupported file type.');

  let document: DocumentInput = { kind: 'file', data, mediaType };
  let inputMode: 'text' | 'pdf' | 'image' = mediaType === 'application/pdf' ? 'pdf' : 'image';
  if (mediaType === 'application/pdf') {
    const pdf = await inspectPdf(data);
    const strategy = choosePdfInput(pdf.pages, pdf.text);
    if (strategy === 'too_many_pages') {
      return err(413, 'too_many_pages', `PDF has more than ${MAX_PDF_PAGES} pages.`);
    }
    if (strategy === 'unreadable') return err(400, 'invalid_file', 'The PDF cannot be read.');
    if (strategy === 'text' && pdf.text) {
      document = { kind: 'text', text: pdf.text, title: file.name };
      inputMode = 'text';
    }
  }

  // --- AI кредит ---
  const { data: creditData, error: creditError } = await supabase.rpc('consume_ai_credit', { p_org: org.id });
  if (creditError) {
    const m = creditError.message;
    if (m.includes('guest_ai_limit_reached')) return err(402, 'ai_limit_reached', 'Free AI analyses used up.');
    if (m.includes('trial_expired')) return err(402, 'trial_expired', 'Trial expired.');
    if (m.includes('no_ai_credits')) return err(402, 'no_ai_credits', 'No AI credits available.');
    console.error('consume_ai_credit failed', creditError);
    return err(500, 'ai_unavailable', 'Could not check AI credits.');
  }
  const credit = creditData as Credit;
  const admin = createAdminClient();

  const refund = async () => {
    const { error } = await admin.rpc('refund_ai_credit', {
      p_user_id: user.id,
      p_source: credit.source,
      p_subscription_id: credit.subscription_id,
    });
    if (error) console.error('refund_ai_credit failed', error);
  };

  // --- Claude ---
  let result: Awaited<ReturnType<typeof extractDocumentWithClaude>>;
  try {
    result = await extractDocumentWithClaude({ document, org: { name: org.name, eik: org.eik }, note, locale });
  } catch (e) {
    await refund();
    if (e instanceof AiNotConfiguredError) return err(503, 'ai_not_configured', 'AI is not configured.');
    if (e instanceof AiRefusedError) return err(422, 'ai_refused', 'AI could not process this document.');
    if (e instanceof AiInvalidOutputError) return err(502, 'ai_unavailable', 'AI returned no readable result.');
    if (e instanceof Anthropic.RateLimitError) return err(503, 'ai_unavailable', 'AI service is busy.');
    if (e instanceof Anthropic.BadRequestError) {
      console.error('Claude bad request', e.message);
      return err(422, 'invalid_file', 'The document cannot be read.');
    }
    if (e instanceof Anthropic.APIError) console.error('Claude API error', e.status, e.message);
    else console.error('extract-document failed', e);
    return err(502, 'ai_unavailable', 'AI service is temporarily unavailable.');
  }

  // --- оригинал в private storage (папка на организацията) ---
  const filePath = `${org.id}/${randomUUID()}.${extensionFor(mediaType)}`;
  const { error: uploadError } = await admin.storage
    .from(DOCUMENTS_BUCKET)
    .upload(filePath, data, { contentType: mediaType, upsert: false });
  if (uploadError) console.error('document upload failed (draft is saved without file)', uploadError);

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
    input_mode: inputMode,
  };

  const { data: draftId, error: draftError } = await supabase.rpc('create_ai_draft', {
    p_org: org.id,
    p_fields: fields,
    p_ai_metadata: metadata,
    p_confidence: clampConfidence(result.extracted.confidence),
    p_model: result.model,
    p_file_path: uploadError ? null : filePath,
  });
  if (draftError || !draftId) {
    console.error('create_ai_draft failed', draftError);
    if (!uploadError) await admin.storage.from(DOCUMENTS_BUCKET).remove([filePath]);
    return err(500, 'draft_failed', 'The draft could not be saved.');
  }

  const body: ExtractDocumentResponse = {
    draftId: draftId as string,
    extracted: result.extracted,
    credits: { source: credit.source, remaining: credit.remaining },
  };
  return NextResponse.json(body);
}
