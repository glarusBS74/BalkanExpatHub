import { createAdminClient } from "@/lib/supabase/admin";
import { issueMagicLink } from "@/lib/onboarding";
import { sendEmail } from "@/lib/resend";
import { signInEmail, waitlistEmail, welcomeBetaEmail } from "@/lib/emails";
import { generateToken } from "@/lib/tokens";
import { normalizeEmail } from "@/lib/format";
import { clientIp, json, originAllowed } from "@/lib/http";
import { rateLimit } from "@/lib/ratelimit";

export const dynamic = "force-dynamic";

const INVITE_TTL_MS = 48 * 60 * 60 * 1000;

/**
 * Beta 30 flow.
 *   email submitted -> slot available?  yes: invite + Beta plan + magic-link email (Resend)
 *                                       no : waitlist (+ confirmation email)
 * The slot decision happens atomically inside Postgres (claim_beta_slot) under an
 * advisory lock, so concurrent submissions can never exceed the cap.
 */
export async function POST(req: Request) {
  if (!originAllowed(req)) return json({ status: "error", message: "Forbidden." }, 403);

  let body: { email?: unknown; website?: unknown };
  try {
    body = await req.json();
  } catch {
    return json({ status: "error", message: "Invalid request." }, 400);
  }

  // Honeypot: real users never fill the hidden "website" field. Pretend success to bots.
  if (typeof body.website === "string" && body.website.length > 0) {
    return json({ status: "granted", message: "Check your inbox for your onboarding link." });
  }

  const email = normalizeEmail(body.email);
  if (!email) return json({ status: "error", message: "Please enter a valid email address." }, 400);

  const ip = clientIp(req);
  if (!rateLimit(`beta:ip:${ip}`, 5, 10 * 60_000) || !rateLimit(`beta:email:${email}`, 3, 60 * 60_000)) {
    return json({ status: "error", message: "Too many attempts. Please try again later." }, 429);
  }

  const admin = createAdminClient();
  const okGranted = { status: "granted", message: "Check your inbox for your onboarding link." };

  try {
    // Already a member? Send a fresh sign-in link (same generic response, no account disclosure).
    const existing = await sendSignInIfMember(admin, email);
    if (existing) return json(okGranted);

    const { hash } = generateToken();
    const { data: outcome, error } = await admin.rpc("claim_beta_slot", {
      p_email: email,
      p_token_hash: hash,
      p_expires_at: new Date(Date.now() + INVITE_TTL_MS).toISOString(),
    });
    if (error) throw error;

    if (outcome === "waitlisted") {
      try {
        await sendEmail(waitlistEmail(email));
      } catch (e) {
        console.error("[beta] waitlist email failed:", (e as Error).message);
      }
      return json({
        status: "waitlisted",
        message: "All 30 Beta seats are taken. You're on the waitlist — we'll email you when a seat opens.",
      });
    }

    if (outcome === "already_member") {
      await sendSignInIfMember(admin, email);
      return json(okGranted);
    }

    // outcome === 'granted': create the auth user (DB trigger grants beta_free) + link.
    let magicUrl: string;
    try {
      magicUrl = await issueMagicLink(email);
    } catch (e) {
      // Release the reserved slot so a failure here never burns one of the 30 seats.
      await admin.from("invites").delete().eq("token_hash", hash).is("used_at", null);
      throw e;
    }

    try {
      await sendEmail(welcomeBetaEmail(email, magicUrl));
    } catch (e) {
      // The account exists now; re-submitting the same email takes the "already member" path
      // and re-sends a link, so the person is never stuck.
      console.error("[beta] welcome email failed:", (e as Error).message);
      return json(
        { status: "error", message: "We reserved your seat but couldn't send the email. Please submit again in a minute." },
        502,
      );
    }

    return json(okGranted);
  } catch (e) {
    console.error("[beta] signup failed:", (e as Error).message);
    return json({ status: "error", message: "Something went wrong. Please try again." }, 500);
  }
}

/** Returns true if `email` already belongs to a profile (and sends a sign-in link unless suspended). */
async function sendSignInIfMember(admin: ReturnType<typeof createAdminClient>, email: string) {
  const { data: profile, error } = await admin
    .from("profiles")
    .select("id, plan_status")
    .eq("email", email)
    .maybeSingle();
  if (error) throw error;
  if (!profile) return false;

  if (profile.plan_status !== "suspended") {
    try {
      await sendEmail(signInEmail(email, await issueMagicLink(email)));
    } catch (e) {
      console.error("[beta] sign-in email failed:", (e as Error).message);
    }
  }
  return true;
}
