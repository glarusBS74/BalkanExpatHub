import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { env } from "@/lib/env";
import { originAllowed } from "@/lib/http";

export const dynamic = "force-dynamic";

const ALLOWED_TYPES = ["invite", "magiclink"] as const;
type OtpType = (typeof ALLOWED_TYPES)[number];

/**
 * Final step of every magic link. It is a POST (submitted from /onboarding/confirm),
 * so email security scanners that pre-fetch links with GET cannot burn the one-time token.
 */
export async function POST(req: Request) {
  const to = (path: string) => NextResponse.redirect(new URL(path, env.siteUrl), 303);

  if (!originAllowed(req)) return to("/login?error=invalid");

  const form = await req.formData();
  const tokenHash = form.get("token_hash");
  const type = form.get("type");

  if (
    typeof tokenHash !== "string" ||
    !/^[A-Za-z0-9_-]{10,200}$/.test(tokenHash) ||
    typeof type !== "string" ||
    !(ALLOWED_TYPES as readonly string[]).includes(type)
  ) {
    return to("/login?error=invalid");
  }

  const supabase = await createClient();
  const { data, error } = await supabase.auth.verifyOtp({ type: type as OtpType, token_hash: tokenHash });
  if (error || !data.user) return to("/login?error=expired");

  // Suspended accounts never get a usable session.
  const { data: profile } = await supabase.from("profiles").select("plan_status, role").eq("id", data.user.id).maybeSingle();
  if (!profile || profile.plan_status === "suspended") {
    await supabase.auth.signOut();
    return to("/login?error=suspended");
  }

  return to(profile.role === "super_admin" ? "/admin" : "/dashboard");
}
