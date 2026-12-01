"use client";

import { useState, useTransition } from "react";
import { revokeInviteAction } from "@/app/admin/actions";
import { PLAN_LABELS, isPlanStatus } from "@/lib/plans";
import { formatDateTime } from "@/lib/format";

export type InviteRow = {
  id: string;
  email: string;
  role: string;
  granted_plan: string;
  source: string;
  created_at: string;
  expires_at: string;
  used_at: string | null;
};

function statusOf(i: InviteRow): "used" | "expired" | "pending" {
  if (i.used_at) return "used";
  return new Date(i.expires_at).getTime() <= Date.now() ? "expired" : "pending";
}

export default function InviteList({ invites }: { invites: InviteRow[] }) {
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  function revoke(id: string) {
    if (!window.confirm("Revoke this invite? The link will stop working.")) return;
    setError(null);
    setBusyId(id);
    startTransition(async () => {
      const res = await revokeInviteAction(id);
      if (!res.ok) setError(res.error ?? "Could not revoke.");
      setBusyId(null);
    });
  }

  return (
    <div className="stack">
      <h2 style={{ margin: 0 }}>Recent invites</h2>
      {error && <div className="msg err" role="alert">{error}</div>}
      <div className="table-wrap card" style={{ padding: 0 }}>
        <table>
          <thead>
            <tr><th>Email</th><th>Role</th><th>Plan</th><th>Source</th><th>Expires</th><th>Status</th><th /></tr>
          </thead>
          <tbody>
            {invites.length === 0 && <tr><td colSpan={7} className="muted">No invites yet.</td></tr>}
            {invites.map((i) => {
              const s = statusOf(i);
              return (
                <tr key={i.id}>
                  <td>{i.email}</td>
                  <td>{i.role}</td>
                  <td>{isPlanStatus(i.granted_plan) ? PLAN_LABELS[i.granted_plan] : i.granted_plan}</td>
                  <td>{i.source}</td>
                  <td className="muted">{formatDateTime(i.expires_at)}</td>
                  <td><span className="badge">{s}</span></td>
                  <td>
                    {s === "pending" && (
                      <button type="button" className="chip danger" disabled={busyId === i.id} onClick={() => revoke(i.id)}>
                        Revoke
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
