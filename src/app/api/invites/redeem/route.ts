import { createAdminClient } from "@/lib/supabase/admin";
import { issueMagicLink } from "@/lib/onboarding";
import { sendEmail } from "@/lib/resend";
import { signInEmail, welcomeInviteEmail } from "@/lib/emails";
import { hashToken, TOKEN_PATTERN } from "@/lib/tokens";
import { maskEmail } from "@/lib/format";
import { clientIp, json, originAllowed } from "@/lib/http";
import { rateLimit } from "@/lib/ratelimit";

export const dynamic = "force-dynamic";

/**
 * Redeems an admin-issued invite link. The token alone never signs anyone in: we email a
 * one-time sign-in link to the address the invite was issued for, which proves the
 * invitee controls that mailbox.
 */
export async function POST(req: Request) {
  if (!originAllowed(req)) return json({ ok: false }, 403);

  if (!rateLimit(`redeem:ip:${clientIp(req)}`, 10, 10 * 60_000)) {
    return json({ ok: false, message: "Too many attempts. Please try again later." }, 429);
  }

  let body: { token?: unknown };
  try {
    body = await req.json();
  } catch {
    return json({ ok: false }, 400);
  }
  if (typeof body.token !== "string" || !TOKEN_PATTERN.test(body.token)) {
    return json({ ok: false, message: "This invitation link is not valid." }, 400);
  }

  const admin = createAdminClient();
  try {
    const { data, error } = await admin.rpc("redeem_invite", { p_token_hash: hashToken(body.token) });
    if (error) throw error;

    const outcome = data?.outcome as string | undefined;
    const email = data?.email as string | undefined;

    if (outcome === "invalid") {
      return json({ ok: false, message: "This invitation has expired or was already used." }, 410);
    }
    if (outcome === "blocked") {
      return json({ ok: false, message: "This invitation can't be applied to your account." }, 403);
    }
    if (!email) throw new Error("redeem_invite returned no email");

    const magicUrl = await issueMagicLink(email);
    await sendEmail(outcome === "upgraded" ? signInEmail(email, magicUrl) : welcomeInviteEmail(email, magicUrl));

    return json({ ok: true, message: `We sent a sign-in link to ${maskEmail(email)}.` });
  } catch (e) {
    console.error("[redeem] failed:", (e as Error).message);
    return json({ ok: false, message: "Something went wrong. Please try again." }, 500);
  }
}
