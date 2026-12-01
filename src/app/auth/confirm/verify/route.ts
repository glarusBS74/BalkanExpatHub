import { NextResponse } from 'next/server';
import type { EmailOtpType } from '@supabase/supabase-js';
import { createClient } from '@/lib/supabase/server';
import { verifyGuestToken } from '@/lib/guest-token';
import { convertGuestToMember } from '@/lib/convert-guest';
import { serverEnv } from '@/lib/env';

const ALLOWED_TYPES = new Set(['signup', 'magiclink', 'invite', 'email']);

// POST /auth/confirm/verify — проверява OTP токена от имейла, влиза в новия
// акаунт и прехвърля гост данните (convert_guest_to_member).
export async function POST(request: Request) {
  const form = await request.formData();
  const tokenHash = String(form.get('token_hash') ?? '');
  const type = String(form.get('type') ?? '');
  const guestToken = form.get('g') ? String(form.get('g')) : null;
  const origin = new URL(request.url).origin;

  const back = (path: string) => NextResponse.redirect(new URL(path, origin), { status: 303 });

  if (!tokenHash || !ALLOWED_TYPES.has(type)) return back('/auth/confirm?error=invalid');

  const supabase = await createClient();
  const { data, error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type: type as EmailOtpType });
  if (error || !data.user) {
    console.error('verifyOtp failed', error);
    return back('/auth/confirm?error=expired');
  }

  const guestId = verifyGuestToken(guestToken, serverEnv.guestLinkSecret());
  if (guestId && guestId !== data.user.id) {
    try {
      await convertGuestToMember(guestId, data.user.id);
    } catch (e) {
      console.error(e);
      return back('/app?welcome=1&converted=0');
    }
  }

  return back('/app?welcome=1');
}
