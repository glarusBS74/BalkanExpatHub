import { createHash } from 'node:crypto';
import { createAdminClient } from '@/lib/supabase/admin';

// Лимити по IP / потребител / глобално. Броячът е в базата (rate_limit_hit),
// за да работи и при няколко сървърни инстанции (Vercel). IP адресите не се
// пазят в чист вид — само като солен хеш.

export interface RateRule {
  key: string;
  limit: number;
  windowSeconds: number;
}

export function clientIp(headers: Headers): string {
  const forwarded = headers.get('x-forwarded-for')?.split(',')[0]?.trim();
  return forwarded || headers.get('x-real-ip') || 'unknown';
}

export function hashIp(ip: string): string {
  const salt = process.env.GUEST_LINK_SECRET ?? 'balkanexpathub';
  return createHash('sha256').update(`${salt}:${ip}`).digest('hex').slice(0, 32);
}

/** Връща името на първото нарушено правило или null. При грешка в базата — блокира (fail-closed). */
export async function checkRateLimits(rules: RateRule[]): Promise<string | null> {
  const admin = createAdminClient();
  for (const rule of rules) {
    const { data, error } = await admin.rpc('rate_limit_hit', {
      p_key: rule.key,
      p_limit: rule.limit,
      p_window_seconds: rule.windowSeconds,
    });
    if (error) {
      console.error('rate_limit_hit failed', error);
      return rule.key;
    }
    if (data !== true) return rule.key;
  }
  return null;
}

export const AI_DAILY_LIMIT = Math.max(1, Number(process.env.AI_DAILY_LIMIT ?? 500) || 500);
