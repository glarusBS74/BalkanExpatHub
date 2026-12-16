import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { checkRateLimits, clientIp, hashIp } from '@/lib/rate-limit.server';

// POST /api/auth/guest { captchaToken? } → анонимна (гост) сесия.
// Защита от злоупотреба (всеки гост = 3 безплатни AI анализа):
//  * лимит нови гости по IP;
//  * Cloudflare Turnstile — токенът се проверява от Supabase Auth, когато
//    CAPTCHA е включена в Supabase (Authentication → Attack Protection).
export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (user) return NextResponse.json({ status: 'existing' });

  const body = (await request.json().catch(() => ({}))) as { captchaToken?: string };
  const captchaToken = typeof body.captchaToken === 'string' && body.captchaToken.length < 4096 ? body.captchaToken : undefined;

  const ip = hashIp(clientIp(request.headers));
  const blocked = await checkRateLimits([
    { key: `guest:ip:${ip}:h`, limit: 5, windowSeconds: 3600 },
    { key: `guest:ip:${ip}:d`, limit: 20, windowSeconds: 86_400 },
  ]);
  if (blocked) {
    return blocked.error
      ? NextResponse.json({ error: { code: 'guest_failed' } }, { status: 503 })
      : NextResponse.json({ error: { code: 'rate_limited' } }, { status: 429 });
  }

  const { error } = await supabase.auth.signInAnonymously({ options: { captchaToken } });
  if (error) {
    const code = /captcha/i.test(error.message) ? 'captcha_failed' : 'guest_failed';
    console.error('signInAnonymously failed', error.message);
    return NextResponse.json({ error: { code } }, { status: code === 'captcha_failed' ? 400 : 502 });
  }
  return NextResponse.json({ status: 'created' });
}
