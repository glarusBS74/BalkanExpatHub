import Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import {
  AI_EXTRACT_MODEL,
  EXTRACT_SYSTEM_PROMPT,
  ExtractedDocumentSchema,
  buildUserPrompt,
  type AllowedMediaType,
  type ExtractedDocument,
} from '@/lib/ai-extract';

// САМО СЪРВЪР. Ключът се чете от ANTHROPIC_API_KEY.
let client: Anthropic | null = null;
function getClient(): Anthropic {
  if (!process.env.ANTHROPIC_API_KEY) throw new AiNotConfiguredError();
  client ??= new Anthropic({ timeout: 60_000, maxRetries: 1 });
  return client;
}

export class AiNotConfiguredError extends Error {
  constructor() {
    super('ANTHROPIC_API_KEY is not set');
  }
}
export class AiRefusedError extends Error {}
export class AiInvalidOutputError extends Error {}

export interface ExtractResult {
  extracted: ExtractedDocument;
  model: string;
  usage: { input_tokens: number; output_tokens: number };
}

export async function extractDocumentWithClaude(input: {
  data: Buffer;
  mediaType: AllowedMediaType;
  org: { name: string; eik?: string | null };
  note: string | null;
}): Promise<ExtractResult> {
  const base64 = input.data.toString('base64');
  const fileBlock: Anthropic.Beta.BetaContentBlockParam =
    input.mediaType === 'application/pdf'
      ? { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: base64 } }
      : { type: 'image', source: { type: 'base64', media_type: input.mediaType, data: base64 } };

  const response = await getClient().beta.messages.parse({
    model: AI_EXTRACT_MODEL,
    max_tokens: 4096,
    // Икономия: ниско ниво на усилие стига за извличане на полета.
    output_config: { effort: 'low', format: betaZodOutputFormat(ExtractedDocumentSchema) },
    // При отказ от класификаторите API-то повтаря заявката на резервен модел.
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    // Стабилен системен промпт → кешира се между заявките.
    system: [{ type: 'text', text: EXTRACT_SYSTEM_PROMPT, cache_control: { type: 'ephemeral' } }],
    messages: [
      {
        role: 'user',
        content: [fileBlock, { type: 'text', text: buildUserPrompt(input.org, input.note) }],
      },
    ],
  });

  if (response.stop_reason === 'refusal') throw new AiRefusedError('Claude declined to process the document');
  if (!response.parsed_output) throw new AiInvalidOutputError(`No parsed output (stop_reason: ${response.stop_reason})`);

  return {
    extracted: response.parsed_output,
    model: response.model,
    usage: { input_tokens: response.usage.input_tokens, output_tokens: response.usage.output_tokens },
  };
}
