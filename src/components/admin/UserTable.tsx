"use client";

import { useState, useTransition } from "react";
import { setPlanAction } from "@/app/admin/actions";
import { PLAN_LABELS, PLAN_STATUSES, type PlanStatus } from "@/lib/plans";
import { formatDateTime } from "@/lib/format";

export type UserRow = {
  id: string;
  email: string;
  full_name: string | null;
  role: string;
  plan_status: PlanStatus;
  created_at: string;
};

export default function UserTable({ users, currentUserId }: { users: UserRow[]; currentUserId: string }) {
  // Optimistic overrides so a click feels instant; the server revalidates right after.
  const [overrides, setOverrides] = useState<Record<string, PlanStatus>>({});
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  function choose(u: UserRow, plan: PlanStatus) {
    const current = overrides[u.id] ?? u.plan_status;
    if (plan === current) return;
    if (plan === "suspended" && !window.confirm(`Suspend ${u.email}? They will be signed out and blocked.`)) return;

    setError(null);
    setPendingId(u.id);
    setOverrides((o) => ({ ...o, [u.id]: plan }));
    startTransition(async () => {
      const res = await setPlanAction(u.id, plan);
      if (!res.ok) {
        setOverrides((o) => ({ ...o, [u.id]: current }));
        setError(res.error ?? "Update failed.");
      } else if (res.error) {
        setError(res.error);
      }
      setPendingId(null);
    });
  }

  return (
    <div className="stack">
      {error && <div className="msg err" role="alert">{error}</div>}
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>User</th>
              <th>Role</th>
              <th>Plan — click to switch</th>
              <th>Joined</th>
            </tr>
          </thead>
          <tbody>
            {users.length === 0 && (
              <tr>
                <td colSpan={4} className="muted">No users found.</td>
              </tr>
            )}
            {users.map((u) => {
              const plan = overrides[u.id] ?? u.plan_status;
              const locked = u.id === currentUserId || u.role === "super_admin";
              return (
                <tr key={u.id}>
                  <td>
                    <div>{u.email}</div>
                    {u.full_name && <div className="muted">{u.full_name}</div>}
                  </td>
                  <td>{u.role}</td>
                  <td>
                    <div className="row" style={{ gap: 6 }} role="group" aria-label={`Plan for ${u.email}`}>
                      {PLAN_STATUSES.map((p) => (
                        <button
                          key={p}
                          type="button"
                          className={`chip ${plan === p ? "active" : ""} ${p === "suspended" ? "suspended danger" : ""}`}
                          disabled={locked || pendingId === u.id}
                          aria-pressed={plan === p}
                          title={locked ? "Super-admin accounts (and your own) can't be changed here" : undefined}
                          onClick={() => choose(u, p)}
                        >
                          {PLAN_LABELS[p]}
                        </button>
                      ))}
                    </div>
                  </td>
                  <td className="muted">{formatDateTime(u.created_at)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
