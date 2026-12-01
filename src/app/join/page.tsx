import JoinForm from "@/components/JoinForm";
import { createAdminClient } from "@/lib/supabase/admin";
import { hashToken, TOKEN_PATTERN } from "@/lib/tokens";
import { maskEmail } from "@/lib/format";
import { PLAN_LABELS, isPlanStatus } from "@/lib/plans";

export const dynamic = "force-dynamic";

export default async function JoinPage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token } = await searchParams;

  let invite: { email: string; role: string; plan: string } | null = null;
  if (token && TOKEN_PATTERN.test(token)) {
    const { data } = await createAdminClient().rpc("peek_invite", { p_token_hash: hashToken(token) });
    if (data && !data.invalid) invite = data;
  }

  return (
    <main className="narrow">
      <div className="card stack">
        <h1>You're invited</h1>
        {invite && token ? (
          <>
            <p>
              This invitation is for <strong>{maskEmail(invite.email)}</strong> with the{" "}
              <strong>{isPlanStatus(invite.plan) ? PLAN_LABELS[invite.plan] : invite.plan}</strong> plan.
            </p>
            <p className="muted">We'll email a one-time sign-in link to that address to confirm it's you.</p>
            <JoinForm token={token} />
          </>
        ) : (
          <div className="msg err">This invitation is invalid, expired, or has already been used.</div>
        )}
      </div>
    </main>
  );
}
