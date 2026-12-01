import { createHmac, timingSafeEqual } from 'node:crypto';

// Подписан токен, който доказва, че заявката за регистрация е дошла от
// конкретна гост сесия. Слага се в линка от имейла, за да може след
// потвърждение (дори от друг браузър) да се извика convert_guest_to_member.
// Формат: base64url("<guestId>.<expUnixSeconds>").base64url(HMAC-SHA256)

const DEFAULT_TTL_SECONDS = 48 * 60 * 60;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function sign(payload: string, secret: string): string {
  return createHmac('sha256', secret).update(payload).digest('base64url');
}

export function signGuestToken(
  guestId: string,
  secret: string,
  ttlSeconds: number = DEFAULT_TTL_SECONDS,
  now: Date = new Date(),
): string {
  if (!UUID_RE.test(guestId)) throw new Error('Invalid guest id');
  const exp = Math.floor(now.getTime() / 1000) + ttlSeconds;
  const payload = Buffer.from(`${guestId}.${exp}`).toString('base64url');
  return `${payload}.${sign(payload, secret)}`;
}

/** Връща guestId или null, ако токенът е невалиден/изтекъл/подправен. */
export function verifyGuestToken(token: string | null | undefined, secret: string, now: Date = new Date()): string | null {
  if (!token) return null;
  const [payload, signature, extra] = token.split('.');
  if (!payload || !signature || extra !== undefined) return null;

  const expected = Buffer.from(sign(payload, secret));
  const actual = Buffer.from(signature);
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) return null;

  const [guestId, expRaw] = Buffer.from(payload, 'base64url').toString('utf8').split('.');
  const exp = Number(expRaw);
  if (!guestId || !UUID_RE.test(guestId) || !Number.isFinite(exp)) return null;
  if (exp * 1000 <= now.getTime()) return null;
  return guestId;
}
