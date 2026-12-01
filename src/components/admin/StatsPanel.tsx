"use client";

import { useEffect, useState } from "react";
import { PLAN_LABELS, PLAN_STATUSES } from "@/lib/plans";

export type Stats = {
  counts: Record<string, number>;
  total_users: number;
  beta_cap: number;
  beta_pending_invites: number;
  waitlist: number;
};

const POLL_MS = 10_000;

export default function StatsPanel({ initial }: { initial: Stats }) {
  const [stats, setStats] = useState<Stats>(initial);
  const [live, setLive] = useState(true);

  useEffect(() => setStats(initial), [initial]);

  useEffect(() => {
    let cancelled = false;
    async function poll() {
      try {
        const res = await fetch("/api/admin/stats", { cache: "no-store" });
        if (!res.ok) throw new Error(String(res.status));
        const data = (await res.json()) as Stats;
        if (!cancelled) {
          setStats(data);
          setLive(true);
        }
      } catch {
        if (!cancelled) setLive(false);
      }
    }
    const id = setInterval(poll, POLL_MS);
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, []);

  const betaUsed = (stats.counts.beta_free ?? 0) + stats.beta_pending_invites;
  const betaPct = stats.beta_cap > 0 ? Math.min(100, Math.round((betaUsed / stats.beta_cap) * 100)) : 100;

  return (
    <section className="stack" aria-label="Live user counts">
      <div className="row" style={{ justifyContent: "space-between" }}>
        <h2 style={{ margin: 0 }}>Users by plan</h2>
        <span className="muted" title="Refreshes every 10 seconds">
          {live ? "● live" : "○ offline — retrying"}
        </span>
      </div>
      <div className="grid">
        <div className="stat">
          <div className="n">{stats.total_users}</div>
          <div className="l">Total users</div>
        </div>
        {PLAN_STATUSES.map((p) => (
          <div className="stat" key={p}>
            <div className="n">{stats.counts[p] ?? 0}</div>
            <div className="l">{PLAN_LABELS[p]}</div>
          </div>
        ))}
        <div className="stat">
          <div className="n">{stats.waitlist}</div>
          <div className="l">On waitlist</div>
        </div>
      </div>
      <div className="card stack">
        <div className="row" style={{ justifyContent: "space-between" }}>
          <strong>Beta seats</strong>
          <span>
            {betaUsed} / {stats.beta_cap}{" "}
            <span className="muted">
              ({stats.counts.beta_free ?? 0} active + {stats.beta_pending_invites} pending)
            </span>
          </span>
        </div>
        <div className={`meter ${betaPct >= 100 ? "exceeded" : betaPct >= 80 ? "warning" : ""}`}>
          <span style={{ width: `${betaPct}%` }} />
        </div>
      </div>
    </section>
  );
}
