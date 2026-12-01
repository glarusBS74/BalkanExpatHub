"use client";

import { useActionState, useState } from "react";
import { createInviteAction, type InviteState } from "@/app/admin/actions";
import { INVITE_PLANS, INVITE_ROLES, PLAN_LABELS } from "@/lib/plans";

export default function InviteForm() {
  const [state, action, pending] = useActionState<InviteState | null, FormData>(createInviteAction, null);
  const [copied, setCopied] = useState(false);

  async function copy(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      /* clipboard unavailable — the link is selectable */
    }
  }

  return (
    <div className="card stack">
      <h2 style={{ margin: 0 }}>Generate invite link</h2>
      <form action={action} className="stack">
        <div>
          <label htmlFor="inv-email">Invitee email</label>
          <input id="inv-email" name="email" type="email" required maxLength={254} placeholder="accountant@firm.bg" />
        </div>
        <div className="row" style={{ alignItems: "flex-end" }}>
          <div style={{ flex: 1, minWidth: 130 }}>
            <label htmlFor="inv-role">Role</label>
            <select id="inv-role" name="role" defaultValue="accountant">
              {INVITE_ROLES.map((r) => (
                <option key={r} value={r}>{r}</option>
              ))}
            </select>
          </div>
          <div style={{ flex: 1, minWidth: 130 }}>
            <label htmlFor="inv-plan">Granted plan</label>
            <select id="inv-plan" name="plan" defaultValue="vip_free">
              {INVITE_PLANS.map((p) => (
                <option key={p} value={p}>{PLAN_LABELS[p]}</option>
              ))}
            </select>
          </div>
          <div style={{ width: 110 }}>
            <label htmlFor="inv-days">Valid (days)</label>
            <input id="inv-days" name="days" type="number" min={1} max={90} defaultValue={14} required />
          </div>
        </div>
        <label style={{ display: "flex", gap: 8, alignItems: "center", color: "inherit" }}>
          <input type="checkbox" name="send_email" defaultChecked /> Also email the invitation (via Resend)
        </label>
        <button type="submit" disabled={pending}>{pending ? "Creating…" : "Create invite"}</button>
      </form>

      {state && !state.ok && <div className="msg err" role="alert">{state.error}</div>}
      {state?.ok && state.link && (
        <div className="stack">
          <div className="msg ok" role="status">
            Invite created for {state.email}.{" "}
            {state.emailed ? "Email sent." : "No email sent — share the link yourself."}
          </div>
          <code className="link">{state.link}</code>
          <div className="row">
            <button type="button" className="ghost" onClick={() => copy(state.link!)}>{copied ? "Copied ✓" : "Copy link"}</button>
            <span className="muted">Shown once — only a hash is stored. Lost it? Revoke and create a new one.</span>
          </div>
        </div>
      )}
    </div>
  );
}
