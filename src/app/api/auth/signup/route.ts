import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { signGuestToken } from '@/lib/guest-token';
import { sendAuthEmail } from '@/lib/email';
import { convertGuestToMember } from '@/lib/convert-guest';
import { publicEnv, serverEnv } from '@/lib/env';
import { EMAIL_RE, jsonError } from '@/lib/http';
import { checkRateLimits, clientIp, hashIp } from '@/lib/rate-limit.server';
import { isLocale } from '@/i18n/config';
import { getLocale } from '@/i18n/server';

// POST /api/auth/signup
// { mode: 'password', email, password } → имейл за потвърждение (Resend)
//                                         или директен вход, ако акаунтът съществува
// { mode: 'magic', email }              → Magic Link (Resend), нов или съществуващ акаунт
export async function POST(request: Request) {
  let body: { mode?: string; email?: string; password?: string; captchaToken?: string; locale?: string };
  try {
    body = await request.json();
  } catch {
    return jsonError(400, 'invalid_json', 'Невалидна заявка.');
  }

  const mode = body.mode === 'magic' ? 'magic' : body.mode === 'password' ? 'password' : null;
  const email = (body.email ?? '').trim().toLowerCase();
  const password = body.password ?? '';

  if (!mode) return jsonError(400, 'invalid_mode', 'Невалиден режим.');
  if (!EMAIL_RE.test(email) || email.length > 254) return jsonError(400, 'invalid_email', 'Въведи валиден имейл.');
  if (mode === 'password' && (password.length < 8 || password.length > 72)) {
    return jsonError(400, 'weak_password', 'Паролата трябва да е между 8 и 72 символа.');
  }

  // Регистрацията тръгва само от гост сесия — оттам знаем чии данни да прехвърлим.
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return jsonError(401, 'no_session', 'Няма активна сесия. Презареди страницата.');
  if (!user.is_anonymous) return jsonError(400, 'already_registered', 'Вече си влязъл в регистриран акаунт.');

  // Защита от спам с имейли (Resend) и от пробване на пароли.
  const ip = hashIp(clientIp(request.headers));
  const blocked = await checkRateLimits([
    { key: `signup:guest:${user.id}`, limit: 5, windowSeconds: 600 },
    { key: `signup:ip:${ip}`, limit: 10, windowSeconds: 3600 },
    { key: `signup:email:${email}`, limit: 5, windowSeconds: 3600 },
  ]);
  if (blocked) {
    return blocked.error
      ? jsonError(503, 'signup_failed', 'Rate limiting is unavailable.')
      : jsonError(429, 'rate_limited', 'Too many attempts.');
  }

  const guestId = user.id;
  const guestToken = signGuestToken(guestId, serverEnv.guestLinkSecret());
  const admin = createAdminClient();

  const { data, error } = await admin.auth.admin.generateLink(
    mode === 'password' ? { type: 'signup', email, password } : { type: 'magiclink', email },
  );

  if (error || !data?.properties) {
    const exists = error?.code === 'email_exists' || error?.code === 'user_already_exists' || error?.status === 422;

    // Съществуващ акаунт + парола → вход и прехвърляне веднага (паролата доказва собствеността).
    if (mode === 'password' && exists) {
      const { data: signIn, error: signInError } = await supabase.auth.signInWithPassword({
        email,
        password,
        options: { captchaToken: typeof body.captchaToken === 'string' ? body.captchaToken : undefined },
      });
      if (signInError || !signIn.user) {
        return jsonError(
          401,
          'invalid_credentials',
          'Този имейл вече е регистриран. Провери паролата или използвай Magic Link.',
        );
      }
      try {
        await convertGuestToMember(guestId, signIn.user.id);
      } catch (e) {
        console.error(e);
        return jsonError(500, 'conversion_failed', 'Влезе успешно, но данните не бяха прехвърлени. Опитай отново.');
      }
      return NextResponse.json({ status: 'signed_in' });
    }

    console.error('generateLink failed', error);
    return jsonError(400, 'signup_failed', 'Не успяхме да създадем линк за регистрация. Опитай отново.');
  }

  const { hashed_token, verification_type } = data.properties;
  const link = new URL('/auth/confirm', publicEnv.siteUrl());
  link.searchParams.set('token_hash', hashed_token);
  link.searchParams.set('type', verification_type);
  link.searchParams.set('g', guestToken);

  try {
    const locale = isLocale(body.locale) ? body.locale : await getLocale();
    await sendAuthEmail(email, link.toString(), mode === 'password' ? 'confirm_signup' : 'magic_link', locale);
  } catch (e) {
    console.error(e);
    return jsonError(502, 'email_failed', 'Имейлът не можа да бъде изпратен. Опитай отново след малко.');
  }

  return NextResponse.json({ status: 'email_sent' });
}
