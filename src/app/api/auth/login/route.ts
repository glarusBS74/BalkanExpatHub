import { createAdminClient } from "@/lib/supabase/admin";
import { issueMagicLink } from "@/lib/onboarding";
import { sendEmail } from "@/lib/resend";
import { signInEmail } from "@/lib/emails";
import { normalizeEmail } from "@/lib/format";
import { clientIp, json, originAllowed } from "@/lib/http";
import { rateLimit } from "@/lib/ratelimit";

export const dynamic = "force-dynamic";

/** Passwordless sign-in for existing members. Always answers the same way (no account enumeration). */
export async function POST(req: Request) {
  if (!originAllowed(req)) return json({ ok: false }, 403);

  let body: { email?: unknown };
  try {
    body = await req.json();
  } catch {
    return json({ ok: false }, 400);
  }

  const email = normalizeEmail(body.email);
  if (!email) return json({ ok: false, message: "Please enter a valid email address." }, 400);

  if (!rateLimit(`login:ip:${clientIp(req)}`, 10, 10 * 60_000) || !rateLimit(`login:email:${email}`, 3, 15 * 60_000)) {
    return json({ ok: false, message: "Too many attempts. Please try again later." }, 429);
  }

  try {
    const admin = createAdminClient();
    const { data: profile } = await admin
      .from("profiles")
      .select("plan_status")
      .eq("email", email)
      .maybeSingle();

    if (profile && profile.plan_status !== "suspended") {
      await sendEmail(signInEmail(email, await issueMagicLink(email)));
    }
  } catch (e) {
    console.error("[login] failed:", (e as Error).message);
  }

  return json({ ok: true, message: "If that address has an account, a sign-in link is on its way." });
}
