"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { env } from "@/lib/env";
import { generateToken } from "@/lib/tokens";
import { normalizeEmail } from "@/lib/format";
import { sendEmail } from "@/lib/resend";
import { partnerInviteEmail } from "@/lib/emails";
import { INVITE_PLANS, INVITE_ROLES, PLAN_LABELS, isPlanStatus, type PlanStatus } from "@/lib/plans";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Every action below is a public POST endpoint. Authorization is NOT done here in JS alone:
// the database functions (admin_*) re-check is_super_admin() against the caller's own JWT,
// so a forged request from a non-admin fails at the database.

export async function setPlanAction(userId: string, plan: PlanStatus): Promise<{ ok: boolean; error?: string }> {
  if (!UUID.test(userId) || !isPlanStatus(plan)) return { ok: false, error: "Invalid request." };

  const supabase = await createClient();
  const { error } = await supabase.rpc("admin_set_plan", { p_user_id: userId, p_plan: plan });
  if (error) {
    return { ok: false, error: error.code === "42501" ? "Not authorised." : error.message };
  }

  // Suspension also revokes access at the auth layer (existing sessions die at next refresh).
  try {
    await createAdminClient().auth.admin.updateUserById(userId, {
      ban_duration: plan === "suspended" ? "876000h" : "none",
    });
  } catch (e) {
    console.error("[admin] ban toggle failed:", (e as Error).message);
    return { ok: true, error: "Plan updated, but the auth-level block could not be changed." };
  }

  revalidatePath("/admin");
  return { ok: true };
}

export type InviteState = {
  ok: boolean;
  error?: string;
  link?: string;
  email?: string;
  emailed?: boolean;
};

export async function createInviteAction(_prev: InviteState | null, formData: FormData): Promise<InviteState> {
  const email = normalizeEmail(formData.get("email"));
  const role = String(formData.get("role") ?? "");
  const plan = String(formData.get("plan") ?? "");
  const days = Number(formData.get("days"));
  const shouldEmail = formData.get("send_email") === "on";

  if (!email) return { ok: false, error: "Enter a valid email address." };
  if (!(INVITE_ROLES as readonly string[]).includes(role)) return { ok: false, error: "Invalid role." };
  if (!(INVITE_PLANS as readonly string[]).includes(plan)) return { ok: false, error: "Invalid plan." };
  if (!Number.isInteger(days) || days < 1 || days > 90) return { ok: false, error: "Expiry must be 1–90 days." };

  const { token, hash } = generateToken();
  const supabase = await createClient();
  const { error } = await supabase.rpc("admin_create_invite", {
    p_email: email,
    p_role: role,
    p_plan: plan,
    p_token_hash: hash,
    p_expires_at: new Date(Date.now() + days * 86_400_000).toISOString(),
  });
  if (error) return { ok: false, error: error.code === "42501" ? "Not authorised." : "Could not create the invite." };

  const link = new URL("/join", env.siteUrl);
  link.searchParams.set("token", token);

  let emailed = false;
  if (shouldEmail) {
    try {
      await sendEmail(partnerInviteEmail(email, link.toString(), PLAN_LABELS[plan as PlanStatus], role));
      emailed = true;
    } catch (e) {
      console.error("[admin] invite email failed:", (e as Error).message);
    }
  }

  revalidatePath("/admin");
  // The raw token is shown exactly once — only its hash is stored.
  return { ok: true, link: link.toString(), email, emailed };
}

export async function revokeInviteAction(inviteId: string): Promise<{ ok: boolean; error?: string }> {
  if (!UUID.test(inviteId)) return { ok: false, error: "Invalid request." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("admin_revoke_invite", { p_invite_id: inviteId });
  if (error) return { ok: false, error: error.code === "42501" ? "Not authorised." : "Could not revoke." };
  revalidatePath("/admin");
  return { ok: true };
}
