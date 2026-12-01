import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { env } from "@/lib/env";

/**
 * Creates (or finds) the auth user for `email` and returns a link to OUR confirm page
 * carrying the one-time token hash. Supabase does not send any email here — we send it
 * ourselves through Resend.
 *
 * New user  -> `invite` link: creates the auth user; the DB trigger then builds the
 *              profile and consumes the matching invite (role + plan).
 * Existing  -> `magiclink`.
 */
export async function issueMagicLink(email: string): Promise<string> {
  const admin = createAdminClient();

  let res = await admin.auth.admin.generateLink({ type: "invite", email });
  if (res.error) {
    res = await admin.auth.admin.generateLink({ type: "magiclink", email });
  }
  if (res.error || !res.data?.properties?.hashed_token) {
    throw new Error(`generateLink failed: ${res.error?.message ?? "no token"}`);
  }

  const { hashed_token, verification_type } = res.data.properties;
  const url = new URL("/onboarding/confirm", env.siteUrl);
  url.searchParams.set("token_hash", hashed_token);
  url.searchParams.set("type", verification_type === "invite" ? "invite" : "magiclink");
  return url.toString();
}
